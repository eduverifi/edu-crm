from django.db import transaction
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework import generics, status
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from educonnect.agencies.models import get_user_agency
from educonnect.courses.models import Course
from educonnect.documents.serializers import DocumentSerializer
from educonnect.documents.views import get_documents_for_user
from educonnect.students.models import StudentAgencyLink
from educonnect.students.permissions import IsStudent
from educonnect.students.serializers import (
    EducationRecordSerializer,
    EnglishTestSerializer,
    StudentIdentitySerializer,
    StudentSerializer,
    WorkExperienceSerializer,
)
from educonnect.universities.models import University

from .duplicates import compute_university_duplicate_signals
from .models import Application, ApplicationStatusHistory
from .permissions import (
    IsApplicationAccessAllowed,
    IsStudentOrApprovedAgency,
)
from .serializers import (
    ApplicationSerializer,
    ApplicationStatusHistorySerializer,
    ApplicationStatusUpdateSerializer,
)
from .transitions import (
    EDITABLE_APPLICATION_STATUSES,
    ApplicationTransitionError,
    transition_application_status,
)

UNIVERSITY_VISIBLE_STATUSES = {"submitted", "under_review", "more_info", "accepted", "rejected"}


def _accessible_applications(user):
    queryset = Application.objects.select_related(
        "student",
        "university",
        "course",
        "course__department",
        "created_by",
        "agency",
        "submit_requested_by",
        "submit_confirmed_by",
    )
    if user.role == "STUDENT":
        return queryset.filter(student__user=user)

    if user.role == "AGENT":
        agency = get_user_agency(user)
        if not agency:
            return queryset.none()
        return queryset.filter(
            student__agency_links__agency=agency,
            student__agency_links__status=StudentAgencyLink.Status.APPROVED,
        ).distinct()

    if user.role == "UNIVERSITY":
        return queryset.filter(
            university__user=user,
            university__status=University.Status.ACTIVE,
            application_status__in=UNIVERSITY_VISIBLE_STATUSES,
        )

    return queryset.none()


class ApplicationListCreateAPIView(generics.ListCreateAPIView):
    serializer_class = ApplicationSerializer

    def get_permissions(self):
        if self.request.method == "POST":
            return [IsStudentOrApprovedAgency()]
        return [IsApplicationAccessAllowed()]

    def get_queryset(self):
        return _accessible_applications(self.request.user)

    def get_serializer_context(self):
        context = super().get_serializer_context()
        user = getattr(self.request, "user", None)
        if user and user.is_authenticated and user.role == "UNIVERSITY" and self.request.method == "GET":
            uni = University.objects.filter(user=user, status=University.Status.ACTIVE).first()
            if uni:
                context["duplicate_signals_map"] = compute_university_duplicate_signals(uni.id)
        return context

    def perform_create(self, serializer):
        with transaction.atomic():
            agency = get_user_agency(self.request.user) if self.request.user.role == "AGENT" else None
            application = serializer.save(
                application_status="draft",
                created_by=self.request.user,
                agency=agency,
            )
            ApplicationStatusHistory.objects.create(
                application=application,
                previous_status="",
                new_status="draft",
                changed_by=self.request.user,
                changed_by_agency=agency,
                remarks="Application created as draft.",
            )


class ApplicationDetailUpdateAPIView(generics.RetrieveUpdateDestroyAPIView):
    serializer_class = ApplicationSerializer

    def get_permissions(self):
        if self.request.method in {"PUT", "PATCH", "DELETE"}:
            return [IsStudentOrApprovedAgency()]
        return [IsApplicationAccessAllowed()]

    def get_queryset(self):
        return _accessible_applications(self.request.user)

    def get_serializer_context(self):
        context = super().get_serializer_context()
        user = getattr(self.request, "user", None)
        if user and user.is_authenticated and user.role == "UNIVERSITY" and self.request.method == "GET":
            uni = University.objects.filter(user=user, status=University.Status.ACTIVE).first()
            if uni:
                context["duplicate_signals_map"] = compute_university_duplicate_signals(uni.id)
        return context

    def perform_update(self, serializer):
        instance = serializer.instance
        if instance.application_status not in EDITABLE_APPLICATION_STATUSES:
            raise PermissionDenied("Submitted or reviewed applications cannot be edited.")

        previous_status = instance.application_status
        requested_status = serializer.validated_data.pop("application_status", previous_status)

        with transaction.atomic():
            serializer.save(awaiting_student_confirmation=False)
            if requested_status != previous_status:
                try:
                    transition_application_status(
                        serializer.instance,
                        requested_status,
                        self.request.user,
                        remarks=self.request.data.get("remarks", ""),
                    )
                except ApplicationTransitionError as exc:
                    raise ValidationError(exc.to_payload()) from exc
                serializer.instance.refresh_from_db()

    def perform_destroy(self, instance):
        if instance.application_status != "draft":
            raise ValidationError(
                {"detail": "Only draft applications can be deleted."},
            )
        instance.delete()


class ApplicationStatusUpdateAPIView(APIView):
    permission_classes = [IsAuthenticated]

    def patch(self, request, pk):
        if request.user.role not in {"STUDENT", "AGENT", "UNIVERSITY"} and not request.user.is_superuser:
            return Response(
                {"detail": "You are not authorized to update application status."},
                status=status.HTTP_403_FORBIDDEN,
            )

        base_qs = (
            Application.objects.all()
            if request.user.is_superuser
            else _accessible_applications(request.user)
        )
        application = get_object_or_404(base_qs, pk=pk)

        serializer = ApplicationStatusUpdateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        new_status = serializer.validated_data["new_status"]
        remarks = serializer.validated_data["remarks"]

        try:
            updated_application = transition_application_status(
                application,
                new_status,
                request.user,
                remarks=remarks,
            )
        except ApplicationTransitionError as exc:
            return Response(exc.to_payload(), status=exc.status_code)

        return Response(
            ApplicationSerializer(updated_application, context={"request": request}).data,
            status=status.HTTP_200_OK,
        )


class ApplicationConfirmSubmitAPIView(APIView):
    """One-tap confirmation by the Student to submit an agency-prepared application."""

    permission_classes = [IsAuthenticated, IsStudent]

    def post(self, request, pk):
        application = get_object_or_404(_accessible_applications(request.user), pk=pk)
        remarks = (request.data.get("remarks") or "").strip()
        try:
            updated_application = transition_application_status(
                application,
                "submitted",
                request.user,
                remarks=remarks,
            )
        except ApplicationTransitionError as exc:
            return Response(exc.to_payload(), status=exc.status_code)

        return Response(
            ApplicationSerializer(updated_application, context={"request": request}).data,
            status=status.HTTP_200_OK,
        )


class ApplicationStatusHistoryListAPIView(generics.ListAPIView):
    serializer_class = ApplicationStatusHistorySerializer
    permission_classes = [IsApplicationAccessAllowed]

    def get_queryset(self):
        application = get_object_or_404(
            _accessible_applications(self.request.user),
            pk=self.kwargs["pk"],
        )
        return ApplicationStatusHistory.objects.filter(
            application=application,
        ).select_related("changed_by", "changed_by_agency").order_by("-changed_at")


class ApplicationStudentDossierAPIView(APIView):
    permission_classes = [IsApplicationAccessAllowed]

    def get(self, request, pk):
        application = get_object_or_404(_accessible_applications(request.user), pk=pk)
        student = application.student
        if not student:
            return Response(
                {
                    "student": None,
                    "identity_documents": [],
                    "english_tests": [],
                    "education_records": [],
                    "work_experiences": [],
                    "documents": [],
                },
            )

        documents_qs = get_documents_for_user(request.user).filter(student=student)
        return Response(
            {
                "student": StudentSerializer(student, context={"request": request}).data,
                "identity_documents": StudentIdentitySerializer(
                    student.identity_documents.all(),
                    many=True,
                ).data,
                "english_tests": EnglishTestSerializer(
                    student.english_tests.all(),
                    many=True,
                ).data,
                "education_records": EducationRecordSerializer(
                    student.education_records.all(),
                    many=True,
                ).data,
                "work_experiences": WorkExperienceSerializer(
                    student.work_experiences.all(),
                    many=True,
                ).data,
                "documents": DocumentSerializer(documents_qs, many=True).data,
            },
        )


class CatalogUniversityListAPIView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        universities = University.objects.filter(
            status=University.Status.ACTIVE,
        ).order_by("name")
        data = [
            {
                "id": uni.id,
                "name": uni.name,
                "country": uni.country,
                "state": uni.state,
                "city": uni.city,
            }
            for uni in universities
        ]
        return Response(data)


class CatalogCourseListAPIView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        today = timezone.localdate()
        courses = Course.objects.filter(
            status=Course.Status.ACTIVE,
            department__status="ACTIVE",
            department__university__status=University.Status.ACTIVE,
        ).select_related("department", "department__university").order_by("course_name")

        university_id = request.query_params.get("university")
        if university_id:
            courses = courses.filter(department__university_id=university_id)

        country = (request.query_params.get("country") or "").strip()
        if country:
            courses = courses.filter(department__university__country__iexact=country)

        state = (request.query_params.get("state") or "").strip()
        if state:
            courses = courses.filter(department__university__state__iexact=state)

        qualification_level = (request.query_params.get("qualification_level") or "").strip()
        if qualification_level:
            courses = courses.filter(qualification_level__iexact=qualification_level)

        selected_intake = (request.query_params.get("intake") or "").strip()
        student_id_param = request.query_params.get("student")

        applied_map = {}
        if request.user.role == "STUDENT":
            student_apps = Application.objects.filter(student__user=request.user).values_list(
                "course_id",
                "intake",
            )
            for course_id, intake in student_apps:
                applied_map.setdefault(course_id, []).append(intake)
        elif request.user.role == "AGENT" and student_id_param:
            agency = get_user_agency(request.user)
            if agency:
                student_apps = Application.objects.filter(
                    student_id=student_id_param,
                    student__agency_links__agency=agency,
                    student__agency_links__status=StudentAgencyLink.Status.APPROVED,
                ).values_list("course_id", "intake")
                for course_id, intake in student_apps:
                    applied_map.setdefault(course_id, []).append(intake)

        data = []
        for course in courses:
            applied_intakes = applied_map.get(course.course_id, [])
            course_intake = course.effective_intake
            match_intake = selected_intake or course_intake
            already_applied = bool(
                match_intake
                and any(item.strip().lower() == match_intake.lower() for item in applied_intakes),
            )

            closed_reason = ""
            if course.seat_available <= 0:
                closed_reason = "Full (0 seats)"
            elif course.application_start_date > today:
                closed_reason = f"Opens {course.application_start_date}"
            elif course.application_end_date < today:
                closed_reason = f"Closed ({course.application_end_date})"

            data.append(
                {
                    "course_id": course.course_id,
                    "course_name": course.course_name,
                    "course_details": course.course_details or "",
                    "qualification_level": course.qualification_level,
                    "degree_type": course.degree_type,
                    "course_duration": course.course_duration,
                    "duration_unit": course.duration_unit,
                    "study_mode": course.study_mode,
                    "delivery_mode": course.delivery_mode,
                    "medium_of_instruction": course.medium_of_instruction,
                    "department_id": course.department_id,
                    "department_name": course.department.name,
                    "university_id": course.department.university_id,
                    "university_name": course.department.university.name,
                    "university_city": course.department.university.city,
                    "university_state": course.department.university.state,
                    "university_country": course.department.university.country,
                    "seat_available": course.seat_available,
                    "application_start_date": course.application_start_date,
                    "application_end_date": course.application_end_date,
                    "intake": course_intake,
                    "is_open": not closed_reason,
                    "closed_reason": closed_reason,
                    "applied_intakes": applied_intakes,
                    "already_applied": already_applied,
                },
            )
        return Response(data)
