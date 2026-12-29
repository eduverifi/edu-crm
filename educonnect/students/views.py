from django.core.exceptions import ValidationError as DjangoValidationError
from django.core.validators import validate_email
from django.db import transaction
from django.db.models import Q
from django.utils import timezone
from rest_framework import status
from rest_framework import viewsets
from rest_framework.decorators import action
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response

from educonnect.agencies.models import Agency
from educonnect.agencies.models import get_user_agency
from educonnect.agencies.models import normalize_invite_code
from educonnect.universities.models import University

from .models import EducationRecord
from .models import EnglishTest
from .models import Student
from .models import StudentAgencyLink
from .models import StudentIdentity
from .models import WorkExperience
from .models import normalize_identity_number
from .permissions import UNIVERSITY_VISIBLE_APPLICATION_STATUSES
from .permissions import IsAgent
from .permissions import IsStudent
from .permissions import IsStudentOrLinkedAgencyProfile
from .permissions import IsStudentOrLinkedAgencyRecord
from .serializers import EducationRecordSerializer
from .serializers import EnglishTestSerializer
from .serializers import StudentAgencyLinkSerializer
from .serializers import StudentIdentitySerializer
from .serializers import StudentSerializer
from .serializers import WorkExperienceSerializer


class StudentViewSet(viewsets.ModelViewSet):
    serializer_class = StudentSerializer
    permission_classes = [IsAuthenticated, IsStudentOrLinkedAgencyProfile]
    http_method_names = ["get", "post", "put", "patch", "head", "options"]

    def get_queryset(self):
        user = self.request.user
        base_qs = Student.objects.prefetch_related(
            "agency_links__agency",
            "identity_documents",
            "english_tests",
            "education_records",
            "documents",
            "applications",
        )

        if user.role == "STUDENT":
            return base_qs.filter(user=user)

        if user.role == "AGENT":
            agency = get_user_agency(user)
            if not agency:
                return base_qs.none()
            return base_qs.filter(
                agency_links__agency=agency,
                agency_links__status=StudentAgencyLink.Status.APPROVED,
            ).distinct()

        if user.role == "UNIVERSITY":
            return base_qs.filter(
                applications__university__user=user,
                applications__university__status=University.Status.ACTIVE,
                applications__application_status__in=UNIVERSITY_VISIBLE_APPLICATION_STATUSES,
            ).distinct()

        return base_qs.none()

    def perform_create(self, serializer):
        with transaction.atomic():
            student = serializer.save()
            agency = get_user_agency(self.request.user)
            if agency:
                StudentAgencyLink.objects.create(
                    student=student,
                    agency=agency,
                    status=StudentAgencyLink.Status.APPROVED,
                    initiated_by=self.request.user,
                    responded_at=timezone.now(),
                )

    @action(
        detail=False,
        methods=["get"],
        url_path="my-profile",
        permission_classes=[IsAuthenticated, IsStudent],
    )
    def my_profile(self, request):
        student = self.get_queryset().first()
        if not student:
            return Response(
                {"detail": "Student profile not found."},
                status=status.HTTP_404_NOT_FOUND,
            )
        serializer = self.get_serializer(student)
        return Response(serializer.data)

    @action(
        detail=False,
        methods=["get"],
        url_path="available-agencies",
        permission_classes=[IsAuthenticated, IsStudent],
    )
    def available_agencies(self, request):
        agencies = (
            Agency.objects.filter(status=Agency.Status.ACTIVE)
            .order_by("name")
            .values("id", "name", "contact_email", "country", "city")
        )
        return Response(list(agencies))

    def _find_existing_student(self, email, doc_type, issuing_country, doc_number):
        if email:
            existing_student = Student.objects.filter(
                Q(email_address__iexact=email) | Q(user__email__iexact=email),
            ).first()
            if existing_student:
                return existing_student

        if doc_number:
            id_filters = Q(document_number__iexact=doc_number)
            if doc_type:
                id_filters &= Q(document_type__iexact=doc_type)
            if issuing_country:
                id_filters &= Q(issuing_country__iexact=issuing_country)
            identity = (
                StudentIdentity.objects.select_related("student")
                .filter(id_filters)
                .first()
            )
            if identity:
                return identity.student
        return None

    def _handle_existing_student_link(self, request, agency, existing_student):
        link = StudentAgencyLink.objects.filter(
            student=existing_student,
            agency=agency,
        ).first()

        if link and link.status == StudentAgencyLink.Status.APPROVED:
            return Response(
                {
                    "action": "already_linked",
                    "detail": "This student is already linked to your agency.",
                    "link": StudentAgencyLinkSerializer(link).data,
                },
                status=status.HTTP_200_OK,
            )
        if link and link.status == StudentAgencyLink.Status.PENDING:
            return Response(
                {
                    "action": "already_pending",
                    "detail": "A link request is already pending student approval.",
                    "link": StudentAgencyLinkSerializer(link).data,
                },
                status=status.HTTP_200_OK,
            )

        with transaction.atomic():
            if link:
                link.status = StudentAgencyLink.Status.PENDING
                link.initiated_by = request.user
                link.allow_submit_on_behalf = False
                link.responded_at = None
                link.save(
                    update_fields=[
                        "status",
                        "initiated_by",
                        "allow_submit_on_behalf",
                        "responded_at",
                        "updated_at",
                    ],
                )
            else:
                link = StudentAgencyLink.objects.create(
                    student=existing_student,
                    agency=agency,
                    status=StudentAgencyLink.Status.PENDING,
                    initiated_by=request.user,
                )
        return Response(
            {
                "action": "link_requested",
                "detail": (
                    "A student profile with those details already exists. "
                    "A link request has been sent for student approval."
                ),
                "link": StudentAgencyLinkSerializer(link).data,
            },
            status=status.HTTP_201_CREATED,
        )

    @action(
        detail=False,
        methods=["post"],
        url_path="onboard-or-link",
        permission_classes=[IsAuthenticated, IsAgent],
    )
    def onboard_or_link(self, request):
        """
        Agency adds a student by email or normalized passport/identity, or sends a link
        request if the student already exists in the platform.
        """
        agency = get_user_agency(request.user)
        email = (request.data.get("email_address") or "").strip()
        first_name = (request.data.get("first_name") or "").strip()
        last_name = (request.data.get("last_name") or "").strip()
        mobile_number = (request.data.get("mobile_number") or "").strip()
        country = (request.data.get("country") or "").strip()
        doc_type = (request.data.get("document_type") or "").strip().upper()
        issuing_country = (request.data.get("issuing_country") or "").strip()
        doc_number = normalize_identity_number(
            request.data.get("document_number") or "",
        )

        if not email and not doc_number:
            return Response(
                {"detail": "Enter an email address or identity document number."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        if email:
            try:
                validate_email(email)
            except DjangoValidationError:
                return Response(
                    {"email_address": ["Enter a valid email address."]},
                    status=status.HTTP_400_BAD_REQUEST,
                )

        if doc_number and doc_type == "PASSPORT" and not issuing_country:
            return Response(
                {"issuing_country": ["Issuing country is required for a passport."]},
                status=status.HTTP_400_BAD_REQUEST,
            )

        existing_student = self._find_existing_student(
            email,
            doc_type,
            issuing_country,
            doc_number,
        )
        if existing_student:
            return self._handle_existing_student_link(
                request,
                agency,
                existing_student,
            )

        if not first_name:
            return Response(
                {"first_name": ["First name is required to register a new student."]},
                status=status.HTTP_400_BAD_REQUEST,
            )

        student_serializer = StudentSerializer(
            data={
                "first_name": first_name,
                "last_name": last_name,
                "email_address": email,
                "mobile_number": mobile_number,
                "country": country,
            },
            context={"request": request, "allow_minimal_onboard": True},
        )
        student_serializer.is_valid(raise_exception=True)

        with transaction.atomic():
            new_student = student_serializer.save()
            if doc_type and doc_number:
                identity_serializer = StudentIdentitySerializer(
                    data={
                        "student": new_student.id,
                        "document_type": doc_type,
                        "issuing_country": issuing_country,
                        "document_number": doc_number,
                        "is_primary_identity_document": True,
                    },
                    context={"request": request},
                )
                if identity_serializer.is_valid():
                    identity_serializer.save()

            link = StudentAgencyLink.objects.create(
                student=new_student,
                agency=agency,
                status=StudentAgencyLink.Status.APPROVED,
                initiated_by=request.user,
                responded_at=timezone.now(),
            )

        return Response(
            {
                "action": "created_and_linked",
                "detail": "New student profile created and linked to your agency.",
                "student": StudentSerializer(
                    new_student,
                    context={"request": request},
                ).data,
                "link": StudentAgencyLinkSerializer(link).data,
            },
            status=status.HTTP_201_CREATED,
        )


class StudentAgencyLinkViewSet(viewsets.ModelViewSet):
    serializer_class = StudentAgencyLinkSerializer
    http_method_names = ["get", "post", "patch", "delete", "head", "options"]

    def get_permissions(self):
        return [IsAuthenticated()]

    def get_queryset(self):
        user = self.request.user
        qs = StudentAgencyLink.objects.select_related(
            "student",
            "agency",
        ).prefetch_related(
            "student__documents",
            "student__applications",
        )
        if user.role == "STUDENT":
            return qs.filter(student__user=user)
        if user.role == "AGENT":
            agency = get_user_agency(user)
            return qs.filter(agency=agency) if agency else qs.none()
        return qs.none()

    def create(self, request, *args, **kwargs):
        if request.user.role not in {"STUDENT", "AGENT"}:
            return Response(status=status.HTTP_403_FORBIDDEN)
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        student = serializer.validated_data["student"]
        agency = serializer.validated_data["agency"]

        is_student = request.user.role == "STUDENT"
        target_status = (
            StudentAgencyLink.Status.APPROVED
            if is_student
            else StudentAgencyLink.Status.PENDING
        )
        responded_at = timezone.now() if is_student else None
        allow_submit = (
            bool(serializer.validated_data.get("allow_submit_on_behalf", False))
            if is_student
            else False
        )

        existing = StudentAgencyLink.objects.filter(
            student=student,
            agency=agency,
        ).first()
        if existing:
            existing.status = target_status
            existing.initiated_by = request.user
            existing.allow_submit_on_behalf = allow_submit
            existing.responded_at = responded_at
            existing.save(
                update_fields=[
                    "status",
                    "initiated_by",
                    "allow_submit_on_behalf",
                    "responded_at",
                    "updated_at",
                ],
            )
            link = existing
        else:
            link = StudentAgencyLink.objects.create(
                student=student,
                agency=agency,
                status=target_status,
                allow_submit_on_behalf=allow_submit,
                initiated_by=request.user,
                responded_at=responded_at,
            )

        return Response(
            StudentAgencyLinkSerializer(link).data,
            status=status.HTTP_201_CREATED,
        )

    def partial_update(self, request, *args, **kwargs):
        if request.user.role != "STUDENT":
            return Response(status=status.HTTP_403_FORBIDDEN)
        link = self.get_object()
        if "allow_submit_on_behalf" in request.data:
            link.allow_submit_on_behalf = bool(request.data["allow_submit_on_behalf"])
            link.save(update_fields=["allow_submit_on_behalf", "updated_at"])
        return Response(StudentAgencyLinkSerializer(link).data)

    def destroy(self, request, *args, **kwargs):
        link = self.get_object()
        if request.user.role == "STUDENT":
            link.delete()
            return Response(status=status.HTTP_204_NO_CONTENT)
        if (
            request.user.role == "AGENT"
            and link.status == StudentAgencyLink.Status.PENDING
        ):
            link.delete()
            return Response(status=status.HTTP_204_NO_CONTENT)
        return Response(status=status.HTTP_403_FORBIDDEN)

    @action(
        detail=True,
        methods=["post"],
        url_path="respond",
        permission_classes=[IsAuthenticated, IsStudent],
    )
    def respond(self, request, pk=None):
        link = self.get_object()
        action_name = str(request.data.get("action") or "").strip().lower()
        mapping = {
            "approve": StudentAgencyLink.Status.APPROVED,
            "reject": StudentAgencyLink.Status.REJECTED,
            "revoke": StudentAgencyLink.Status.REVOKED,
        }
        next_status = mapping.get(action_name)
        if not next_status:
            return Response(
                {"detail": "Action must be approve, reject, or revoke."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        if (
            action_name in {"approve", "reject"}
            and link.status != StudentAgencyLink.Status.PENDING
        ):
            return Response(
                {"detail": "Only pending link requests can be approved or rejected."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        if action_name == "revoke" and link.status != StudentAgencyLink.Status.APPROVED:
            return Response(
                {"detail": "Only approved links can be revoked."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        link.status = next_status
        link.responded_at = timezone.now()
        if action_name == "approve":
            link.allow_submit_on_behalf = bool(
                request.data.get("allow_submit_on_behalf", False),
            )
        elif action_name in {"reject", "revoke"}:
            link.allow_submit_on_behalf = False
        link.save(
            update_fields=[
                "status",
                "allow_submit_on_behalf",
                "responded_at",
                "updated_at",
            ],
        )
        return Response(
            StudentAgencyLinkSerializer(link).data,
            status=status.HTTP_200_OK,
        )

    @action(
        detail=False,
        methods=["post"],
        url_path="connect-by-code",
        permission_classes=[IsAuthenticated, IsStudent],
    )
    def connect_by_code(self, request):
        code = normalize_invite_code(request.data.get("invite_code", ""))
        if not code:
            return Response(
                {"invite_code": ["Please enter an agency invite code."]},
                status=status.HTTP_400_BAD_REQUEST,
            )

        agency = Agency.objects.filter(
            invite_code__iexact=code,
            status=Agency.Status.ACTIVE,
        ).first()
        if not agency:
            return Response(
                {"invite_code": ["Invalid or inactive agency invite code."]},
                status=status.HTTP_400_BAD_REQUEST,
            )

        student = Student.objects.filter(user=request.user).first()
        if not student:
            return Response(
                {"detail": "No student profile is linked to your account."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        existing = StudentAgencyLink.objects.filter(
            student=student,
            agency=agency,
        ).first()
        if existing and existing.status == StudentAgencyLink.Status.APPROVED:
            return Response(
                {"detail": f"You are already connected to {agency.name}."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        now = timezone.now()
        if existing:
            existing.status = StudentAgencyLink.Status.APPROVED
            existing.initiated_by = request.user
            existing.allow_submit_on_behalf = False
            existing.responded_at = now
            existing.save(
                update_fields=[
                    "status",
                    "initiated_by",
                    "allow_submit_on_behalf",
                    "responded_at",
                    "updated_at",
                ],
            )
            link = existing
        else:
            link = StudentAgencyLink.objects.create(
                student=student,
                agency=agency,
                status=StudentAgencyLink.Status.APPROVED,
                initiated_by=request.user,
                responded_at=now,
            )

        return Response(
            {
                "detail": f"Connected to {agency.name}.",
                "link": StudentAgencyLinkSerializer(link).data,
            },
            status=status.HTTP_201_CREATED,
        )


class _ScopedStudentRecordViewSet(viewsets.ModelViewSet):
    permission_classes = [IsAuthenticated, IsStudentOrLinkedAgencyRecord]
    model_class = None

    def get_queryset(self):
        user = self.request.user
        queryset = self.model_class.objects.select_related("student")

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
                student__applications__university__user=user,
                student__applications__university__status=University.Status.ACTIVE,
                student__applications__application_status__in=UNIVERSITY_VISIBLE_APPLICATION_STATUSES,
            ).distinct()

        return queryset.none()


class StudentIdentityViewSet(_ScopedStudentRecordViewSet):
    serializer_class = StudentIdentitySerializer
    model_class = StudentIdentity


class EnglishTestViewSet(_ScopedStudentRecordViewSet):
    serializer_class = EnglishTestSerializer
    model_class = EnglishTest


class EducationRecordViewSet(_ScopedStudentRecordViewSet):
    serializer_class = EducationRecordSerializer
    model_class = EducationRecord


class WorkExperienceViewSet(_ScopedStudentRecordViewSet):
    serializer_class = WorkExperienceSerializer
    model_class = WorkExperience
