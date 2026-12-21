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
from educonnect.departments.models import Department
from educonnect.documents.models import Document
from educonnect.documents.serializers import DocumentSerializer
from educonnect.documents.views import get_documents_for_user
from educonnect.students.models import (
    EducationRecord,
    Student,
    StudentAgencyLink,
    StudentIdentity,
)
from educonnect.students.permissions import IsStudent, is_approved_linked_agency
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
from .requirements import build_course_requirements_checklist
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

UNIVERSITY_VISIBLE_STATUSES = {"submitted", "under_review", "more_info", "waitlisted", "accepted", "rejected"}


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
                    "requirements_checklist": build_course_requirements_checklist(course.qualification_level),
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
    EducationRecord.EducationLevel.UNDERGRADUATE: [Course.QualificationLevel.UNDERGRADUATE],
    EducationRecord.EducationLevel.TERTIARY: [
        Course.QualificationLevel.UNDERGRADUATE,
        Course.QualificationLevel.POSTGRADUATE,
    ],
    EducationRecord.EducationLevel.POSTGRADUATE: [Course.QualificationLevel.POSTGRADUATE],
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
            raise PermissionDenied("You can only view form options for approved linked students.")
        return student

    def _serialize_education_record(self, rec, label_map):
        return {
            "id": rec.id,
            "education_level": rec.education_level,
            "education_level_label": label_map.get(rec.education_level, rec.education_level),
            "qualification_name": rec.qualification_name or label_map.get(rec.education_level, rec.education_level),
            "institution_name": rec.institution_name or rec.school_name or "",
            "board_university": rec.board_university or "",
            "registration_number": rec.registration_number or "",
            "field_of_study": rec.field_of_study or "",
            "passing_year": str(rec.completion_date.year) if rec.completion_date else "",
            "marks_grade": rec.gpa_cgpa_final_grade or rec.grade_percentage_score or "",
        }

    def get(self, request):
        student = self._resolve_student(request)
        label_map = dict(EducationRecord.EducationLevel.choices)

        # 1. Identity Document Types from database + canonical identity types
        identity_map = dict(BASE_IDENTITY_DOCUMENT_TYPES)
        for raw_type in (
            StudentIdentity.objects.exclude(document_type="")
            .values_list("document_type", flat=True)
            .distinct()
        ):
            code = str(raw_type).strip().upper()
            if code and code not in identity_map:
                identity_map[code] = code.replace("_", " ").title()

        student_identity_record_counts = {}
        student_identity_doc_counts = {}
        serialized_identities = []
        if student is not None:
            for item in student.identity_documents.all().order_by("-is_primary_identity_document", "-id"):
                code = (item.document_type or "").strip().upper()
                if code:
                    student_identity_record_counts[code] = student_identity_record_counts.get(code, 0) + 1
                serialized_identities.append(
                    {
                        "id": item.id,
                        "document_type": code,
                        "document_type_label": identity_map.get(code, code.replace("_", " ").title()),
                        "document_number": item.document_number or "",
                        "issuing_country": item.issuing_country or "",
                        "full_name_on_document": item.full_name_on_document or "",
                        "document_issue_date": (
                            item.document_issue_date.isoformat() if item.document_issue_date else ""
                        ),
                        "document_expiry_date": (
                            item.document_expiry_date.isoformat() if item.document_expiry_date else ""
                        ),
                        "verification_status": item.verification_status or "PENDING",
                    },
                )
            for doc in student.documents.filter(document_category=Document.DocumentCategory.IDENTITY).select_related("identity_record"):
                linked_code = (
                    (doc.identity_record.document_type or "").strip().upper()
                    if doc.identity_record_id and doc.identity_record
                    else ""
                )
                if linked_code:
                    student_identity_doc_counts[linked_code] = student_identity_doc_counts.get(linked_code, 0) + 1
                    continue
                name_low = (doc.document_name or "").lower()
                for code, label in identity_map.items():
                    if label.lower() in name_low or code.lower() in name_low:
                        student_identity_doc_counts[code] = student_identity_doc_counts.get(code, 0) + 1

        identity_document_types = [
            {
                "value": code,
                "label": label,
                "record_count": student_identity_record_counts.get(code, 0),
                "existing_count": student_identity_doc_counts.get(code, 0),
            }
            for code, label in identity_map.items()
        ]

        serialized_identity_docs = (
            DocumentSerializer(
                get_documents_for_user(request.user)
                .filter(student=student, document_category=Document.DocumentCategory.IDENTITY)
                .order_by("-uploaded_at", "-id"),
                many=True,
                context={"request": request},
            ).data
            if student is not None
            else []
        )

        # 2. Student education records & current education level from database
        all_student_records = (
            list(student.education_records.all().order_by("-completion_date", "-id"))
            if student is not None
            else []
        )
        level_counts = {}
        for rec in all_student_records:
            level_counts[rec.education_level] = level_counts.get(rec.education_level, 0) + 1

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

        # Include all model choices plus any distinct DB levels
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
                "is_current": bool(current_education_level and code == current_education_level),
            }
            for code, lbl in level_entries
        ]

        # 3. Dependent qualifications & catalog options for the selected education level
        requested_level = (request.query_params.get("education_level") or "").strip().upper()
        active_level = requested_level or current_education_level

        if active_level:
            matching_levels = {active_level}
            if active_level in {
                EducationRecord.EducationLevel.SSLC,
                EducationRecord.EducationLevel.HIGHER_SECONDARY,
            }:
                matching_levels.add(EducationRecord.EducationLevel.SECONDARY)
            filtered_records = [
                rec for rec in all_student_records if rec.education_level in matching_levels
            ]
        else:
            filtered_records = all_student_records

        serialized_filtered = [self._serialize_education_record(r, label_map) for r in filtered_records]
        serialized_all = [self._serialize_education_record(r, label_map) for r in all_student_records]

        # Dependent institutions, boards/universities, courses, specializations from database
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
                "subtitle": "Upload any other required supporting document (SOP, CV, Recommendation)",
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
                "education_levels": education_levels,
                "current_education_level": current_education_level,
                "selected_education_level": active_level,
                "education_qualifications": serialized_filtered,
                "all_education_records": serialized_all,
                "dependent_options": {
                    "institutions": sorted(institutions_set),
                    "boards_universities": sorted(boards_set),
                    "specializations": sorted(specializations_set),
                    "courses": catalog_courses,
                },
                "supporting_document_types": supporting_document_types,
            },
        )
