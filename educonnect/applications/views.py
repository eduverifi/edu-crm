import json
import urllib.error
import urllib.parse
import urllib.request

from django.conf import settings
from django.db import transaction
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework import generics
from rest_framework import status
from rest_framework.exceptions import PermissionDenied
from rest_framework.exceptions import ValidationError
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from educonnect.agencies.models import get_user_agency
from educonnect.courses.models import Course
from educonnect.departments.models import Department
from educonnect.documents.models import Document
from educonnect.documents.serializers import DocumentSerializer
from educonnect.documents.views import get_documents_for_user
from educonnect.students.models import EducationRecord
from educonnect.students.models import Student
from educonnect.students.models import StudentAgencyLink
from educonnect.students.models import StudentIdentity
from educonnect.students.permissions import IsStudent
from educonnect.students.permissions import is_approved_linked_agency
from educonnect.students.serializers import EducationRecordSerializer
from educonnect.students.serializers import EnglishTestSerializer
from educonnect.students.serializers import StudentIdentitySerializer
from educonnect.students.serializers import StudentSerializer
from educonnect.students.serializers import WorkExperienceSerializer
from educonnect.universities.models import University

from .duplicates import compute_university_duplicate_signals
from .models import Application
from .models import ApplicationStatusHistory
from .permissions import IsApplicationAccessAllowed
from .permissions import IsStudentOrApprovedAgency
from .requirements import build_course_requirements_checklist
from .serializers import ApplicationSerializer
from .serializers import ApplicationStatusHistorySerializer
from .serializers import ApplicationStatusUpdateSerializer
from .transitions import EDITABLE_APPLICATION_STATUSES
from .transitions import ApplicationTransitionError
from .transitions import transition_application_status

UNIVERSITY_VISIBLE_STATUSES = {
    "submitted",
    "under_review",
    "more_info",
    "waitlisted",
    "accepted",
    "rejected",
}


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
    ).prefetch_related(
        "documents__education_record",
        "application_documents__document__education_record",
        "application_documents__education_record",
        "selected_educations",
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
        if (
            user
            and user.is_authenticated
            and user.role == "UNIVERSITY"
            and self.request.method == "GET"
        ):
            uni = University.objects.filter(
                user=user,
                status=University.Status.ACTIVE,
            ).first()
            if uni:
                context["duplicate_signals_map"] = compute_university_duplicate_signals(
                    uni.id,
                )
        return context

    def perform_create(self, serializer):
        with transaction.atomic():
            agency = (
                get_user_agency(self.request.user)
                if self.request.user.role == "AGENT"
                else None
            )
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
        if (
            user
            and user.is_authenticated
            and user.role == "UNIVERSITY"
            and self.request.method == "GET"
        ):
            uni = University.objects.filter(
                user=user,
                status=University.Status.ACTIVE,
            ).first()
            if uni:
                context["duplicate_signals_map"] = compute_university_duplicate_signals(
                    uni.id,
                )
        return context

    def perform_update(self, serializer):
        instance = serializer.instance
        if instance.application_status not in EDITABLE_APPLICATION_STATUSES:
            msg = "Submitted or reviewed applications cannot be edited."
            raise PermissionDenied(msg)

        previous_status = instance.application_status
        requested_status = serializer.validated_data.pop(
            "application_status",
            previous_status,
        )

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
        if (
            request.user.role not in {"STUDENT", "AGENT", "UNIVERSITY"}
            and not request.user.is_superuser
        ):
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
            ApplicationSerializer(
                updated_application,
                context={"request": request},
            ).data,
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
            ApplicationSerializer(
                updated_application,
                context={"request": request},
            ).data,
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
        return (
            ApplicationStatusHistory.objects.filter(
                application=application,
            )
            .select_related("changed_by", "changed_by_agency")
            .order_by("-changed_at")
        )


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
                "student": StudentSerializer(
                    student,
                    context={"request": request},
                ).data,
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

    def _filtered_courses(self, request):
        courses = (
            Course.objects.filter(
                status=Course.Status.ACTIVE,
                department__status="ACTIVE",
                department__university__status=University.Status.ACTIVE,
            )
            .select_related("department", "department__university")
            .order_by("course_name")
        )
        university_id = request.query_params.get("university")
        if university_id:
            courses = courses.filter(department__university_id=university_id)

        country = (request.query_params.get("country") or "").strip()
        if country:
            courses = courses.filter(department__university__country__iexact=country)

        state = (request.query_params.get("state") or "").strip()
        if state:
            courses = courses.filter(department__university__state__iexact=state)

        qualification_level = (
            request.query_params.get("qualification_level") or ""
        ).strip()
        if qualification_level:
            courses = courses.filter(qualification_level__iexact=qualification_level)
        return courses

    def _applied_intakes_map(self, request):
        applied_map = {}
        student_id_param = request.query_params.get("student")
        student_apps = []
        if request.user.role == "STUDENT":
            student_apps = Application.objects.filter(
                student__user=request.user,
            ).values_list("course_id", "intake")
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
        return applied_map

    def get(self, request):
        today = timezone.localdate()
        courses = self._filtered_courses(request)
        selected_intake = (request.query_params.get("intake") or "").strip()
        applied_map = self._applied_intakes_map(request)

        data = []
        for course in courses:
            applied_intakes = applied_map.get(course.course_id, [])
            course_intake = course.effective_intake
            match_intake = selected_intake or course_intake
            already_applied = bool(
                match_intake
                and any(
                    item.strip().lower() == match_intake.lower()
                    for item in applied_intakes
                ),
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
                    "requirements_checklist": build_course_requirements_checklist(
                        course.qualification_level,
                    ),
                    "is_open": not closed_reason,
                    "closed_reason": closed_reason,
                    "applied_intakes": applied_intakes,
                    "already_applied": already_applied,
                },
            )
        return Response(data)


EDUCATION_LEVEL_RANK = {
    EducationRecord.EducationLevel.DOCTORAL: 9,
    EducationRecord.EducationLevel.POSTGRADUATE: 8,
    EducationRecord.EducationLevel.UNDERGRADUATE: 7,
    EducationRecord.EducationLevel.TERTIARY: 6,
    EducationRecord.EducationLevel.DIPLOMA: 5,
    EducationRecord.EducationLevel.HIGHER_SECONDARY: 4,
    EducationRecord.EducationLevel.CERTIFICATE: 3,
    EducationRecord.EducationLevel.SECONDARY: 2,
    EducationRecord.EducationLevel.SSLC: 1,
    EducationRecord.EducationLevel.OTHER: 0,
}

EDUCATION_LEVEL_TO_COURSE_LEVELS = {
    EducationRecord.EducationLevel.SSLC: [
        Course.QualificationLevel.CERTIFICATE,
        Course.QualificationLevel.DIPLOMA,
        Course.QualificationLevel.UNDERGRADUATE,
    ],
    EducationRecord.EducationLevel.HIGHER_SECONDARY: [
        Course.QualificationLevel.CERTIFICATE,
        Course.QualificationLevel.DIPLOMA,
        Course.QualificationLevel.UNDERGRADUATE,
    ],
    EducationRecord.EducationLevel.SECONDARY: [
        Course.QualificationLevel.CERTIFICATE,
        Course.QualificationLevel.DIPLOMA,
        Course.QualificationLevel.UNDERGRADUATE,
    ],
    EducationRecord.EducationLevel.CERTIFICATE: [
        Course.QualificationLevel.CERTIFICATE,
        Course.QualificationLevel.DIPLOMA,
    ],
    EducationRecord.EducationLevel.DIPLOMA: [
        Course.QualificationLevel.DIPLOMA,
        Course.QualificationLevel.UNDERGRADUATE,
    ],
    EducationRecord.EducationLevel.UNDERGRADUATE: [
        Course.QualificationLevel.UNDERGRADUATE,
    ],
    EducationRecord.EducationLevel.TERTIARY: [
        Course.QualificationLevel.UNDERGRADUATE,
        Course.QualificationLevel.POSTGRADUATE,
    ],
    EducationRecord.EducationLevel.POSTGRADUATE: [
        Course.QualificationLevel.POSTGRADUATE,
    ],
    EducationRecord.EducationLevel.DOCTORAL: [Course.QualificationLevel.DOCTORAL],
    EducationRecord.EducationLevel.OTHER: [Course.QualificationLevel.OTHER],
}

BASE_IDENTITY_DOCUMENT_TYPES = [
    ("AADHAAR", "Aadhaar Card"),
    ("PASSPORT", "Passport"),
    ("PAN", "PAN Card"),
    ("VOTER_ID", "Voter ID"),
    ("DRIVING_LICENCE", "Driving Licence"),
    ("NATIONAL_ID", "National ID"),
    ("BIRTH_CERTIFICATE", "Birth Certificate"),
]


class ApplicationFormOptionsAPIView(APIView):
    """
    Return database-driven dropdown options for the Student Application form
    (identity document types, student's current & available education levels,
    dependent qualifications, and database institutions/boards/courses).
    """

    permission_classes = [IsAuthenticated, IsStudentOrApprovedAgency]

    def _resolve_student(self, request):
        user = request.user
        if user.role == "STUDENT":
            return Student.objects.filter(user=user).first()
        student_id = request.query_params.get("student")
        if not student_id:
            return None
        student = Student.objects.filter(pk=student_id).first()
        if not student or not is_approved_linked_agency(user, student):
            msg = "You can only view form options for approved linked students."
            raise PermissionDenied(msg)
        return student

    def _serialize_education_record(self, rec, label_map):
        return {
            "id": rec.id,
            "education_level": rec.education_level,
            "education_level_label": label_map.get(
                rec.education_level,
                rec.education_level,
            ),
            "qualification_name": rec.qualification_name
            or label_map.get(rec.education_level, rec.education_level),
            "institution_name": rec.institution_name or rec.school_name or "",
            "board_university": rec.board_university or "",
            "registration_number": rec.registration_number or "",
            "field_of_study": rec.field_of_study or "",
            "passing_year": str(rec.completion_date.year)
            if rec.completion_date
            else "",
            "marks_grade": rec.gpa_cgpa_final_grade or rec.grade_percentage_score or "",
        }

    def _identity_options(self, request, student):
        identity_map = dict(BASE_IDENTITY_DOCUMENT_TYPES)
        for raw_type in (
            StudentIdentity.objects.exclude(document_type="")
            .values_list("document_type", flat=True)
            .distinct()
        ):
            code = str(raw_type).strip().upper()
            if code and code not in identity_map:
                identity_map[code] = code.replace("_", " ").title()

        record_counts = {}
        doc_counts = {}
        serialized_identities = []
        if student is not None:
            for item in student.identity_documents.all().order_by(
                "-is_primary_identity_document",
                "-id",
            ):
                code = (item.document_type or "").strip().upper()
                if code:
                    record_counts[code] = record_counts.get(code, 0) + 1
                serialized_identities.append(
                    {
                        "id": item.id,
                        "document_type": code,
                        "document_type_label": identity_map.get(
                            code,
                            code.replace("_", " ").title(),
                        ),
                        "document_number": item.document_number or "",
                        "issuing_country": item.issuing_country or "",
                        "full_name_on_document": item.full_name_on_document or "",
                        "document_issue_date": (
                            item.document_issue_date.isoformat()
                            if item.document_issue_date
                            else ""
                        ),
                        "document_expiry_date": (
                            item.document_expiry_date.isoformat()
                            if item.document_expiry_date
                            else ""
                        ),
                        "verification_status": item.verification_status or "PENDING",
                    },
                )
            for doc in student.documents.filter(
                document_category=Document.DocumentCategory.IDENTITY,
            ).select_related("identity_record"):
                linked_code = (
                    (doc.identity_record.document_type or "").strip().upper()
                    if doc.identity_record_id and doc.identity_record
                    else ""
                )
                if linked_code:
                    doc_counts[linked_code] = doc_counts.get(linked_code, 0) + 1
                    continue
                name_low = (doc.document_name or "").lower()
                for code, label in identity_map.items():
                    if label.lower() in name_low or code.lower() in name_low:
                        doc_counts[code] = doc_counts.get(code, 0) + 1

        identity_document_types = [
            {
                "value": code,
                "label": label,
                "record_count": record_counts.get(code, 0),
                "existing_count": doc_counts.get(code, 0),
            }
            for code, label in identity_map.items()
        ]
        serialized_identity_docs = (
            DocumentSerializer(
                get_documents_for_user(request.user)
                .filter(
                    student=student,
                    document_category=Document.DocumentCategory.IDENTITY,
                )
                .order_by("-uploaded_at", "-id"),
                many=True,
                context={"request": request},
            ).data
            if student is not None
            else []
        )
        return identity_document_types, serialized_identities, serialized_identity_docs

    def _education_options(self, request, student):
        label_map = dict(EducationRecord.EducationLevel.choices)
        all_student_records = (
            list(student.education_records.all().order_by("-completion_date", "-id"))
            if student is not None
            else []
        )
        level_counts = {}
        for rec in all_student_records:
            level_counts[rec.education_level] = (
                level_counts.get(rec.education_level, 0) + 1
            )

        current_education_level = ""
        if all_student_records:
            sorted_by_rank = sorted(
                all_student_records,
                key=lambda r: (
                    EDUCATION_LEVEL_RANK.get(r.education_level, -1),
                    r.completion_date.toordinal() if r.completion_date else 0,
                    r.id,
                ),
                reverse=True,
            )
            current_education_level = sorted_by_rank[0].education_level

        level_entries = list(EducationRecord.EducationLevel.choices)
        known_level_codes = {code for code, _ in level_entries}
        for db_level in (
            EducationRecord.objects.exclude(education_level="")
            .values_list("education_level", flat=True)
            .distinct()
        ):
            if db_level not in known_level_codes:
                level_entries.append((db_level, db_level.replace("_", " ").title()))
                label_map[db_level] = db_level.replace("_", " ").title()

        education_levels = [
            {
                "value": code,
                "label": lbl,
                "record_count": level_counts.get(code, 0),
                "is_current": bool(
                    current_education_level and code == current_education_level,
                ),
            }
            for code, lbl in level_entries
        ]

        requested_level = (
            (request.query_params.get("education_level") or "").strip().upper()
        )
        active_level = requested_level or current_education_level

        if active_level:
            matching_levels = {active_level}
            if active_level in {
                EducationRecord.EducationLevel.SSLC,
                EducationRecord.EducationLevel.HIGHER_SECONDARY,
            }:
                matching_levels.add(EducationRecord.EducationLevel.SECONDARY)
            filtered_records = [
                rec
                for rec in all_student_records
                if rec.education_level in matching_levels
            ]
        else:
            filtered_records = all_student_records

        return {
            "education_levels": education_levels,
            "current_education_level": current_education_level,
            "active_level": active_level,
            "filtered": [
                self._serialize_education_record(r, label_map) for r in filtered_records
            ],
            "all": [
                self._serialize_education_record(r, label_map)
                for r in all_student_records
            ],
        }

    def _dependent_options(self, active_level):
        # Dependent institutions, boards/universities, courses, specializations.
        edu_scope = (
            EducationRecord.objects.filter(education_level=active_level)
            if active_level
            else EducationRecord.objects.all()
        )
        institutions_set = {
            name.strip()
            for name in edu_scope.values_list("institution_name", flat=True)
            if name and name.strip()
        } | {
            name.strip()
            for name in edu_scope.values_list("school_name", flat=True)
            if name and name.strip()
        }
        boards_set = {
            b.strip()
            for b in edu_scope.values_list("board_university", flat=True)
            if b and b.strip()
        }
        specializations_set = {
            f.strip()
            for f in edu_scope.values_list("field_of_study", flat=True)
            if f and f.strip()
        }

        course_levels = EDUCATION_LEVEL_TO_COURSE_LEVELS.get(active_level, [])
        courses_qs = Course.objects.filter(
            status=Course.Status.ACTIVE,
            department__status=Department.Status.ACTIVE,
            department__university__status=University.Status.ACTIVE,
        ).select_related("department", "department__university")
        if course_levels:
            courses_qs = courses_qs.filter(qualification_level__in=course_levels)
        courses_qs = courses_qs.order_by("course_name")[:100]

        catalog_courses = []
        for c in courses_qs:
            uni_name = c.department.university.name
            if uni_name:
                institutions_set.add(uni_name)
                boards_set.add(uni_name)
            if c.department.name:
                specializations_set.add(c.department.name)
            catalog_courses.append(
                {
                    "course_id": c.course_id,
                    "course_name": c.course_name,
                    "qualification_level": c.qualification_level,
                    "department_name": c.department.name,
                    "university_id": c.department.university_id,
                    "university_name": uni_name,
                },
            )
        return {
            "institutions": sorted(institutions_set),
            "boards_universities": sorted(boards_set),
            "specializations": sorted(specializations_set),
            "courses": catalog_courses,
        }

    def get(self, request):
        student = self._resolve_student(request)
        (
            identity_document_types,
            serialized_identities,
            serialized_identity_docs,
        ) = self._identity_options(request, student)
        edu_data = self._education_options(request, student)
        dependent_options = self._dependent_options(edu_data["active_level"])

        supporting_document_types = [
            {
                "key": "transfer_certificate",
                "title": "Transfer Certificate",
                "subtitle": "Upload Transfer Certificate (TC) if available",
                "category": Document.DocumentCategory.SUPPORTING,
                "tab_group": "SUPPORTING",
                "required": False,
            },
            {
                "key": "conduct_certificate",
                "title": "Conduct Certificate",
                "subtitle": "Upload Conduct / Character Certificate if available",
                "category": Document.DocumentCategory.SUPPORTING,
                "tab_group": "SUPPORTING",
                "required": False,
            },
            {
                "key": "migration_certificate",
                "title": "Migration Certificate",
                "subtitle": "Upload Migration Certificate if applicable",
                "category": Document.DocumentCategory.SUPPORTING,
                "tab_group": "SUPPORTING",
                "required": False,
            },
            {
                "key": "other_supporting",
                "title": "Other Supporting Document",
                "subtitle": (
                    "Upload any other required supporting document "
                    "(SOP, CV, Recommendation)"
                ),
                "category": Document.DocumentCategory.OTHER,
                "tab_group": "OTHER",
                "required": False,
            },
        ]

        return Response(
            {
                "student_id": student.id if student else None,
                "identity_document_types": identity_document_types,
                "student_identities": serialized_identities,
                "identity_documents": serialized_identity_docs,
                "education_levels": edu_data["education_levels"],
                "current_education_level": edu_data["current_education_level"],
                "selected_education_level": edu_data["active_level"],
                "education_qualifications": edu_data["filtered"],
                "all_education_records": edu_data["all"],
                "dependent_options": dependent_options,
                "supporting_document_types": supporting_document_types,
            },
        )


class ApplicationImportFromApiAPIView(APIView):
    """Server-side proxy for Agent/University external verification API calls."""

    permission_classes = [IsAuthenticated]

    def _validate_and_build_request(self, request, application):
        provider = (request.data.get("provider") or "external_api").strip()
        external_reference = (
            request.data.get("external_reference")
            or application.external_reference
            or application.application_number
            or ""
        ).strip()
        api_url = (
            request.data.get("api_url")
            or getattr(settings, "EXTERNAL_VERIFICATION_API_URL", "")
            or ""
        ).strip()
        api_key = (
            request.data.get("api_key")
            or getattr(settings, "EXTERNAL_VERIFICATION_API_KEY", "")
            or ""
        ).strip()
        http_method = (request.data.get("http_method") or "POST").strip().upper()

        if not api_url:
            raise ValidationError(
                {
                    "detail": (
                        "External API URL is not configured. Set "
                        "EXTERNAL_VERIFICATION_API_URL in your .env file."
                    ),
                },
            )

        parsed = urllib.parse.urlparse(api_url)
        if parsed.scheme not in {"http", "https"} or not parsed.netloc:
            raise ValidationError(
                {"detail": "Enter a valid http:// or https:// API endpoint URL."},
            )
        if http_method not in {"GET", "POST"}:
            raise ValidationError({"detail": "HTTP method must be GET or POST."})

        student = application.student
        doc_ids = list(
            get_documents_for_user(request.user)
            .filter(application=application)
            .values_list("id", flat=True),
        )
        outbound_payload = {
            "provider": provider,
            "external_reference": external_reference,
            "application_id": application.id,
            "application_number": application.application_number,
            "student": {
                "id": student.id,
                "first_name": student.first_name,
                "last_name": student.last_name,
                "email_address": student.email_address,
                "date_of_birth": (
                    student.date_of_birth.isoformat()
                    if student.date_of_birth
                    else None
                ),
            },
            "document_ids": doc_ids,
        }
        headers = {
            "Accept": "application/json",
            "User-Agent": "EduConnect-Verifier/1.0",
        }
        if api_key:
            headers["Authorization"] = f"Bearer {api_key}"

        request_body = None
        target_url = api_url
        if http_method == "POST":
            headers["Content-Type"] = "application/json"
            request_body = json.dumps(outbound_payload).encode("utf-8")
        else:
            sep = "&" if "?" in target_url else "?"
            query = urllib.parse.urlencode(
                {
                    "provider": provider,
                    "external_reference": external_reference,
                    "application_id": application.id,
                },
            )
            target_url = f"{target_url}{sep}{query}"

        # Scheme is validated as http/https above.
        outbound_req = urllib.request.Request(  # noqa: S310
            target_url,
            data=request_body,
            headers=headers,
            method=http_method,
        )
        return provider, external_reference, outbound_req

    def post(self, request, pk):
        if (
            request.user.role not in {"AGENT", "UNIVERSITY"}
            and not request.user.is_superuser
        ):
            return Response(
                {
                    "detail": (
                        "Only agencies and universities can connect an external API."
                    ),
                },
                status=status.HTTP_403_FORBIDDEN,
            )

        base_qs = (
            Application.objects.all()
            if request.user.is_superuser
            else _accessible_applications(request.user)
        )
        application = get_object_or_404(base_qs, pk=pk)
        provider, external_reference, outbound_req = self._validate_and_build_request(
            request,
            application,
        )

        try:
            with urllib.request.urlopen(outbound_req, timeout=12) as resp:  # noqa: S310
                raw_body = resp.read(1024 * 1024).decode("utf-8", errors="replace")
                remote_status = resp.status
        except urllib.error.HTTPError as exc:
            err_body = exc.read(8192).decode("utf-8", errors="replace")
            try:
                parsed_err = json.loads(err_body)
            except ValueError:
                parsed_err = err_body
            return Response(
                {
                    "detail": f"External API returned HTTP {exc.code}.",
                    "remote_status": exc.code,
                    "external_response": parsed_err,
                },
                status=status.HTTP_502_BAD_GATEWAY,
            )
        except (urllib.error.URLError, TimeoutError, OSError) as exc:
            return Response(
                {"detail": f"Could not reach external API: {exc}"},
                status=status.HTTP_502_BAD_GATEWAY,
            )

        try:
            parsed_response = json.loads(raw_body) if raw_body.strip() else {}
        except ValueError:
            parsed_response = {"raw_text": raw_body[:4000]}

        return Response(
            {
                "connected": True,
                "provider": provider,
                "external_reference": external_reference,
                "remote_status": remote_status,
                "external_response": parsed_response,
            },
            status=status.HTTP_200_OK,
        )
