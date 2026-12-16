from django.db import transaction
from rest_framework import serializers

from educonnect.agencies.models import Agency, get_user_agency

from .models import (
    EducationRecord,
    EnglishTest,
    Student,
    StudentAgencyLink,
    StudentIdentity,
    WorkExperience,
    normalize_identity_number,
)
from .permissions import is_approved_linked_agency


class _StudentOwnedSerializerMixin:
    """Enforce student ownership or approved agency link on student records."""

    def _resolve_student_for_request(self, attrs):
        request = self.context.get("request")
        user = getattr(request, "user", None)
        if not (user and user.is_authenticated):
            return attrs

        if user.role == "STUDENT":
            student_profile = Student.objects.filter(user=user).first()
            if not student_profile:
                raise serializers.ValidationError(
                    {"student": "No Student profile is linked to your account."},
                )
            requested_student = attrs.get("student")
            if requested_student and requested_student.id != student_profile.id:
                raise serializers.ValidationError(
                    {"student": "You can only manage records for your own student profile."},
                )
            attrs["student"] = student_profile
            return attrs

        if user.role == "AGENT":
            student = attrs.get("student", getattr(self.instance, "student", None))
            if not student:
                raise serializers.ValidationError({"student": "Student is required."})
            if not is_approved_linked_agency(user, student):
                raise serializers.ValidationError(
                    {"student": "You can only manage records for approved linked students."},
                )
            return attrs

        return attrs


class StudentAgencyLinkSerializer(serializers.ModelSerializer):
    agency = serializers.PrimaryKeyRelatedField(
        queryset=Agency.objects.all(),
        required=False,
    )
    agency_name = serializers.CharField(source="agency.name", read_only=True)
    agency_email = serializers.EmailField(source="agency.contact_email", read_only=True)
    student_name = serializers.SerializerMethodField()
    student_email = serializers.EmailField(source="student.email_address", read_only=True)
    pending_documents_count = serializers.SerializerMethodField()
    applications_count = serializers.SerializerMethodField()
    latest_application_status = serializers.SerializerMethodField()

    class Meta:
        model = StudentAgencyLink
        fields = [
            "id",
            "student",
            "student_name",
            "student_email",
            "agency",
            "agency_name",
            "agency_email",
            "status",
            "allow_submit_on_behalf",
            "initiated_by",
            "responded_at",
            "pending_documents_count",
            "applications_count",
            "latest_application_status",
            "created_at",
            "updated_at",
        ]
        read_only_fields = [
            "id",
            "student_name",
            "student_email",
            "agency_name",
            "agency_email",
            "status",
            "initiated_by",
            "responded_at",
            "pending_documents_count",
            "applications_count",
            "latest_application_status",
            "created_at",
            "updated_at",
        ]
        extra_kwargs = {
            "student": {"required": False},
        }

    def get_student_name(self, obj):
        if not obj.student:
            return ""
        return f"{obj.student.first_name} {obj.student.last_name}".strip()

    def get_pending_documents_count(self, obj):
        if obj.status != StudentAgencyLink.Status.APPROVED:
            return 0
        return obj.student.documents.filter(verification_status="PENDING").count()

    def get_applications_count(self, obj):
        if obj.status != StudentAgencyLink.Status.APPROVED:
            return 0
        return obj.student.applications.count()

    def get_latest_application_status(self, obj):
        if obj.status != StudentAgencyLink.Status.APPROVED:
            return ""
        latest = obj.student.applications.order_by("-updated_at").first()
        return latest.application_status if latest else ""

    def validate_agency(self, value):
        if value and value.status != Agency.Status.ACTIVE:
            raise serializers.ValidationError("Selected agency is not active.")
        return value

    def validate(self, attrs):
        request = self.context.get("request")
        user = getattr(request, "user", None)

        if user.role == "STUDENT":
            student_profile = Student.objects.filter(user=user).first()
            if not student_profile:
                raise serializers.ValidationError(
                    {"student": "No Student profile is linked to your account."},
                )
            agency = attrs.get("agency")
            if not agency:
                raise serializers.ValidationError({"agency": "Agency is required."})
            attrs["student"] = student_profile
            attrs["agency"] = agency
        elif user.role == "AGENT":
            agency = get_user_agency(user)
            if not agency:
                raise serializers.ValidationError(
                    {"agency": "No active agency membership found for your account."},
                )
            student = attrs.get("student")
            if not student:
                raise serializers.ValidationError({"student": "Student is required."})
            attrs["agency"] = agency
            attrs["student"] = student
            attrs["allow_submit_on_behalf"] = False

        existing = StudentAgencyLink.objects.filter(
            student=attrs["student"],
            agency=attrs["agency"],
        ).first()
        if existing and existing.status in {
            StudentAgencyLink.Status.APPROVED,
            StudentAgencyLink.Status.PENDING,
        }:
            raise serializers.ValidationError(
                {"detail": f"Link already exists with status {existing.status}."},
            )
        return attrs


class StudentSerializer(serializers.ModelSerializer):
    linked_agencies = serializers.SerializerMethodField()
    has_linked_agency = serializers.SerializerMethodField()
    has_primary_identity = serializers.SerializerMethodField()
    profile_checklist = serializers.SerializerMethodField()

    class Meta:
        model = Student
        fields = "__all__"
        read_only_fields = ("id", "user", "created_at", "updated_at")

    def validate_email_address(self, value):
        cleaned = (value or "").strip()
        if cleaned:
            dup_qs = Student.objects.filter(email_address__iexact=cleaned)
            if self.instance is not None:
                dup_qs = dup_qs.exclude(pk=self.instance.pk)
            if dup_qs.exists():
                raise serializers.ValidationError(
                    "A student profile with this email address already exists.",
                )
        return cleaned

    def get_linked_agencies(self, obj):
        request = self.context.get("request")
        user = getattr(request, "user", None)
        links = obj.agency_links.select_related("agency").all()
        if user and user.role == "AGENT":
            agency = get_user_agency(user)
            links = links.filter(agency=agency) if agency else links.none()
        elif user and user.role == "UNIVERSITY":
            return []
        return StudentAgencyLinkSerializer(links, many=True).data

    def get_has_linked_agency(self, obj):
        return obj.agency_links.filter(status=StudentAgencyLink.Status.APPROVED).exists()

    def get_has_primary_identity(self, obj):
        return obj.identity_documents.filter(is_primary_identity_document=True).exists()

    def get_profile_checklist(self, obj):
        has_personal = bool(
            (obj.first_name or "").strip()
            and obj.date_of_birth is not None
            and (obj.nationality or "").strip()
        )
        has_contact = bool(
            (obj.email_address or "").strip()
            and (obj.mobile_number or "").strip()
            and (obj.country or "").strip()
        )
        has_identity = obj.identity_documents.filter(is_primary_identity_document=True).exists()
        has_english = obj.english_tests.exists()
        has_education = obj.education_records.exists()
        has_documents = obj.documents.exists()
        has_verified_document = obj.documents.filter(verification_status="VERIFIED").exists()
        return {
            "profile": has_personal and has_contact,
            "identity": has_identity,
            "english_tests": has_english,
            "education": has_education,
            "documents": has_documents,
            "verified_document": has_verified_document,
        }


class StudentIdentitySerializer(_StudentOwnedSerializerMixin, serializers.ModelSerializer):
    student = serializers.PrimaryKeyRelatedField(
        queryset=Student.objects.all(),
        required=False,
    )

    class Meta:
        model = StudentIdentity
        fields = "__all__"
        read_only_fields = (
            "id",
            "verification_status",
            "verified_by",
            "verification_date",
            "verification_remarks",
            "created_at",
            "updated_at",
        )
        validators = []

    def validate(self, attrs):
        attrs = self._resolve_student_for_request(attrs)
        doc_type = (
            attrs.get("document_type", getattr(self.instance, "document_type", "")) or ""
        ).strip().upper()
        issuing_country = (
            attrs.get("issuing_country", getattr(self.instance, "issuing_country", "")) or ""
        ).strip()
        doc_number = normalize_identity_number(
            attrs.get("document_number", getattr(self.instance, "document_number", "")),
        )

        if not doc_type:
            raise serializers.ValidationError({"document_type": "Document type is required."})
        if not doc_number:
            raise serializers.ValidationError({"document_number": "Document number is required."})

        attrs["document_type"] = doc_type
        attrs["issuing_country"] = issuing_country
        attrs["document_number"] = doc_number

        duplicate_qs = StudentIdentity.objects.filter(
            document_type__iexact=doc_type,
            issuing_country__iexact=issuing_country,
            document_number__iexact=doc_number,
        )
        if self.instance is not None:
            duplicate_qs = duplicate_qs.exclude(pk=self.instance.pk)
        if duplicate_qs.exists():
            raise serializers.ValidationError(
                {
                    "document_number": (
                        "An identity record with this document type, issuing country, "
                        "and normalized number already exists."
                    ),
                },
            )
        return attrs

    def create(self, validated_data):
        student = validated_data["student"]
        is_primary = validated_data.get("is_primary_identity_document", False)

        with transaction.atomic():
            if is_primary:
                Student.objects.select_for_update().get(pk=student.pk)
                StudentIdentity.objects.filter(
                    student=student,
                    is_primary_identity_document=True,
                ).update(is_primary_identity_document=False)

            return super().create(validated_data)

    def update(self, instance, validated_data):
        student = validated_data.get("student", instance.student)
        is_primary = validated_data.get(
            "is_primary_identity_document",
            instance.is_primary_identity_document,
        )

        with transaction.atomic():
            if is_primary:
                Student.objects.select_for_update().get(pk=student.pk)
                StudentIdentity.objects.filter(
                    student=student,
                    is_primary_identity_document=True,
                ).exclude(pk=instance.pk).update(is_primary_identity_document=False)

            return super().update(instance, validated_data)


class EnglishTestSerializer(_StudentOwnedSerializerMixin, serializers.ModelSerializer):
    student = serializers.PrimaryKeyRelatedField(
        queryset=Student.objects.all(),
        required=False,
    )

    class Meta:
        model = EnglishTest
        fields = "__all__"
        read_only_fields = ("id", "created_at", "updated_at")

    def validate(self, attrs):
        return self._resolve_student_for_request(attrs)


class EducationRecordSerializer(_StudentOwnedSerializerMixin, serializers.ModelSerializer):
    student = serializers.PrimaryKeyRelatedField(
        queryset=Student.objects.all(),
        required=False,
    )

    class Meta:
        model = EducationRecord
        fields = "__all__"
        read_only_fields = ("id", "created_at", "updated_at")

    def validate(self, attrs):
        return self._resolve_student_for_request(attrs)


class WorkExperienceSerializer(_StudentOwnedSerializerMixin, serializers.ModelSerializer):
    student = serializers.PrimaryKeyRelatedField(
        queryset=Student.objects.all(),
        required=False,
    )

    class Meta:
        model = WorkExperience
        fields = "__all__"
        read_only_fields = ("id", "created_at", "updated_at")

    def validate(self, attrs):
        return self._resolve_student_for_request(attrs)
