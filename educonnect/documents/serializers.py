import json
from pathlib import Path

from django.db import transaction
from rest_framework import serializers

from educonnect.applications.models import Application
from educonnect.applications.models import ApplicationDocument
from educonnect.applications.models import ApplicationEducationRecord
from educonnect.students.models import EducationRecord
from educonnect.students.models import Student
from educonnect.students.models import StudentIdentity
from educonnect.students.permissions import is_approved_linked_agency
from educonnect.students.serializers import EducationRecordSerializer
from educonnect.students.serializers import EnglishTestSerializer
from educonnect.students.serializers import StudentIdentitySerializer
from educonnect.students.serializers import WorkExperienceSerializer

from .models import Document

EDITABLE_APPLICATION_STATUSES = {"draft", "ready", "more_info"}
MIN_REVIEW_COMMENT_LENGTH = 5


class DocumentSerializer(serializers.ModelSerializer):
    student = serializers.PrimaryKeyRelatedField(
        queryset=Student.objects.all(),
        required=False,
        allow_null=True,
    )
    application = serializers.PrimaryKeyRelatedField(
        queryset=Application.objects.all(),
        required=False,
        allow_null=True,
    )
    student_name = serializers.SerializerMethodField()
    verified_by_name = serializers.SerializerMethodField()
    verified_by_agency_name = serializers.CharField(
        source="verified_by_agency.name",
        read_only=True,
        default="",
    )
    application_number = serializers.CharField(
        source="application.application_number",
        read_only=True,
    )
    application_status = serializers.CharField(
        source="application.application_status",
        read_only=True,
        default="",
    )
    identity_record = serializers.PrimaryKeyRelatedField(
        queryset=StudentIdentity.objects.all(),
        required=False,
        allow_null=True,
    )
    education_record = serializers.PrimaryKeyRelatedField(
        queryset=EducationRecord.objects.all(),
        required=False,
        allow_null=True,
    )
    identity_type = serializers.SerializerMethodField()
    education_level = serializers.SerializerMethodField()
    education_qualification = serializers.SerializerMethodField()
    attached_application_ids = serializers.SerializerMethodField()
    download_url = serializers.SerializerMethodField()

    class Meta:
        model = Document
        fields = [
            "id",
            "student",
            "student_name",
            "application",
            "application_number",
            "application_status",
            "document_category",
            "document_name",
            "identity_record",
            "identity_type",
            "education_record",
            "education_level",
            "education_qualification",
            "attached_application_ids",
            "document_file",
            "original_filename",
            "download_url",
            "uploaded_at",
            "file_size",
            "expiry_date",
            "verification_status",
            "verified_by",
            "verified_by_name",
            "verified_by_agency",
            "verified_by_agency_name",
            "verification_date",
            "review_comments",
            "created_at",
            "updated_at",
        ]
        read_only_fields = [
            "id",
            "student_name",
            "application_number",
            "application_status",
            "original_filename",
            "education_level",
            "education_qualification",
            "attached_application_ids",
            "download_url",
            "uploaded_at",
            "file_size",
            "verification_status",
            "verified_by",
            "verified_by_name",
            "verified_by_agency",
            "verified_by_agency_name",
            "verification_date",
            "review_comments",
            "created_at",
            "updated_at",
        ]

    def get_student_name(self, obj):
        if not obj.student:
            return ""
        return f"{obj.student.first_name} {obj.student.last_name}".strip()

    def get_verified_by_name(self, obj):
        if not obj.verified_by:
            return ""
        return (obj.verified_by.name or obj.verified_by.email or "").strip()

    def get_identity_type(self, obj):
        if obj.identity_record_id and obj.identity_record:
            return obj.identity_record.document_type or ""
        return ""

    def get_education_level(self, obj):
        if obj.education_record_id and obj.education_record:
            return obj.education_record.education_level or ""
        if obj.document_category == Document.DocumentCategory.SECONDARY_EDUCATION:
            return "SECONDARY"
        if obj.document_category == Document.DocumentCategory.TERTIARY_EDUCATION:
            return "TERTIARY"
        return ""

    def get_education_qualification(self, obj):
        if obj.education_record_id and obj.education_record:
            return obj.education_record.qualification_name or ""
        return ""

    def get_attached_application_ids(self, obj):
        ids = set()
        if obj.application_id:
            ids.add(obj.application_id)
        for att in obj.application_attachments.all():
            ids.add(att.application_id)
        return sorted(ids)

    def get_download_url(self, obj):
        return f"/api/documents/{obj.pk}/download/"

    def _resolve_and_check_student(self, attrs):
        request = self.context.get("request")
        user = getattr(request, "user", None)
        if user and user.is_authenticated and user.role == "STUDENT":
            student_profile = Student.objects.filter(user=user).first()
            if not student_profile:
                raise serializers.ValidationError(
                    {"student": "No Student profile is linked to your account."},
                )
            requested_student = attrs.get("student")
            if requested_student and requested_student.id != student_profile.id:
                raise serializers.ValidationError(
                    {"student": "You can only manage documents for your own profile."},
                )
            attrs["student"] = student_profile

        student = attrs.get("student", getattr(self.instance, "student", None))
        if user and user.is_authenticated and user.role == "AGENT":
            if not student or not is_approved_linked_agency(user, student):
                raise serializers.ValidationError(
                    {
                        "student": (
                            "You can only manage documents for approved linked "
                            "students."
                        ),
                    },
                )
        return student

    def _validate_document_links(self, attrs, student, application):
        current_application = getattr(self.instance, "application", None)
        if (
            current_application is not None
            and current_application.application_status
            not in EDITABLE_APPLICATION_STATUSES
        ):
            raise serializers.ValidationError(
                {
                    "detail": (
                        "Documents attached to a submitted, under_review, accepted, "
                        "or rejected application cannot be modified."
                    ),
                },
            )

        if application and student and application.student_id != student.id:
            raise serializers.ValidationError(
                {
                    "application": (
                        "Selected application does not belong to this student."
                    ),
                },
            )

        identity_record = attrs.get(
            "identity_record",
            getattr(self.instance, "identity_record", None),
        )
        if identity_record and student and identity_record.student_id != student.id:
            raise serializers.ValidationError(
                {
                    "identity_record": (
                        "Selected identity record does not belong to this student."
                    ),
                },
            )

        education_record = attrs.get(
            "education_record",
            getattr(self.instance, "education_record", None),
        )
        if education_record and student and education_record.student_id != student.id:
            raise serializers.ValidationError(
                {
                    "education_record": (
                        "Selected education record does not belong to this student."
                    ),
                },
            )

        is_attaching = (
            "application" in attrs
            and application is not None
            and application != current_application
        )
        if is_attaching:
            if application.application_status not in EDITABLE_APPLICATION_STATUSES:
                raise serializers.ValidationError(
                    {
                        "application": (
                            "Documents can only be attached to applications in "
                            "draft, ready, or more_info status."
                        ),
                    },
                )
            if (
                self.instance is not None
                and self.instance.verification_status
                == Document.VerificationStatus.REJECTED
                and "document_file" not in attrs
            ):
                raise serializers.ValidationError(
                    {
                        "application": (
                            "Rejected documents cannot be attached. Replace the "
                            "file first."
                        ),
                    },
                )

    def validate(self, attrs):
        student = self._resolve_and_check_student(attrs)
        application = attrs.get(
            "application",
            getattr(self.instance, "application", None),
        )
        self._validate_document_links(attrs, student, application)

        if application and not student:
            attrs["student"] = application.student

        return attrs

    def update(self, instance, validated_data):
        new_file = validated_data.get("document_file")
        old_file = instance.document_file
        if new_file:
            validated_data["original_filename"] = Path(new_file.name).name
            # Reset verification and stale rejection comments when file is replaced
            instance.verification_status = Document.VerificationStatus.PENDING
            instance.verified_by = None
            instance.verified_by_agency = None
            instance.verification_date = None
            instance.review_comments = ""

        updated = super().update(instance, validated_data)

        if new_file:
            ApplicationDocument.objects.filter(
                document=updated,
                application__application_status__in=EDITABLE_APPLICATION_STATUSES,
            ).update(
                verification_status=ApplicationDocument.VerificationStatus.PENDING,
                verified_by=None,
                verified_by_agency=None,
                verified_at=None,
                review_comments="",
            )

        if new_file and old_file and old_file.name != updated.document_file.name:
            old_file.storage.delete(old_file.name)

        return updated


class DocumentAttachSerializer(serializers.Serializer):
    application = serializers.PrimaryKeyRelatedField(
        queryset=Application.objects.all(),
        required=False,
        allow_null=True,
    )
    detach_application = serializers.PrimaryKeyRelatedField(
        queryset=Application.objects.all(),
        required=False,
        allow_null=True,
    )
    requirement_key = serializers.CharField(
        max_length=50,
        required=False,
        allow_blank=True,
        default="",
    )
    identity_record = serializers.PrimaryKeyRelatedField(
        queryset=StudentIdentity.objects.all(),
        required=False,
        allow_null=True,
    )
    education_record = serializers.PrimaryKeyRelatedField(
        queryset=EducationRecord.objects.all(),
        required=False,
        allow_null=True,
    )


class DocumentVerificationSerializer(serializers.ModelSerializer):
    class Meta:
        model = Document
        fields = [
            "verification_status",
            "review_comments",
        ]

    def validate(self, attrs):
        status_val = attrs.get("verification_status")
        if status_val not in {
            Document.VerificationStatus.VERIFIED,
            Document.VerificationStatus.REJECTED,
        }:
            raise serializers.ValidationError(
                {
                    "verification_status": (
                        "Verification status must be VERIFIED or REJECTED."
                    ),
                },
            )

        comments = attrs.get(
            "review_comments",
            getattr(self.instance, "review_comments", ""),
        )
        cleaned_comments = (comments or "").strip()
        if "review_comments" in attrs:
            attrs["review_comments"] = cleaned_comments

        if (
            status_val == Document.VerificationStatus.REJECTED
            and len(cleaned_comments) < MIN_REVIEW_COMMENT_LENGTH
        ):
            raise serializers.ValidationError(
                {
                    "review_comments": (
                        "Please provide a clear rejection reason "
                        "(at least 5 characters)."
                    ),
                },
            )
        return attrs


class DocumentUploadWithDetailsSerializer(serializers.ModelSerializer):
    """
    Upload a document together with its related student information.
    """

    student = serializers.PrimaryKeyRelatedField(
        queryset=Student.objects.all(),
        required=False,
        allow_null=True,
    )
    application = serializers.PrimaryKeyRelatedField(
        queryset=Application.objects.all(),
        required=False,
        allow_null=True,
    )
    details = serializers.JSONField(
        write_only=True,
        required=False,
        default=dict,
    )

    DETAILS_CONFIG = {
        Document.DocumentCategory.IDENTITY: (
            "identity_record",
            StudentIdentitySerializer,
        ),
        Document.DocumentCategory.ENGLISH_TEST: (
            "english_test_record",
            EnglishTestSerializer,
        ),
        Document.DocumentCategory.EDUCATION: (
            "education_record",
            EducationRecordSerializer,
        ),
        Document.DocumentCategory.SECONDARY_EDUCATION: (
            "education_record",
            EducationRecordSerializer,
        ),
        Document.DocumentCategory.TERTIARY_EDUCATION: (
            "education_record",
            EducationRecordSerializer,
        ),
        Document.DocumentCategory.WORK_EXPERIENCE: (
            "work_experience_record",
            WorkExperienceSerializer,
        ),
    }

    class Meta:
        model = Document
        fields = [
            "student",
            "application",
            "document_category",
            "document_name",
            "document_file",
            "expiry_date",
            "details",
        ]

    def validate_details(self, value):
        # Multipart form submissions send JSON as a string.
        if isinstance(value, str):
            try:
                value = json.loads(value)
            except json.JSONDecodeError as error:
                msg = "Document details must contain valid JSON."
                raise serializers.ValidationError(msg) from error

        if not isinstance(value, dict):
            msg = "Document details must be a JSON object."
            raise serializers.ValidationError(msg)

        return value

    def _resolve_upload_student(self, attrs):
        request = self.context.get("request")
        user = getattr(request, "user", None)
        if user and user.is_authenticated and user.role == "STUDENT":
            student_profile = Student.objects.filter(user=user).first()
            if not student_profile:
                raise serializers.ValidationError(
                    {"student": "No Student profile is linked to your account."},
                )
            requested_student = attrs.get("student")
            if requested_student and requested_student.id != student_profile.id:
                raise serializers.ValidationError(
                    {
                        "student": (
                            "You can only upload documents for your own profile."
                        ),
                    },
                )
            attrs["student"] = student_profile

        student = attrs.get("student")
        if not student:
            raise serializers.ValidationError({"student": "Student is required."})
        if (
            user
            and user.is_authenticated
            and user.role == "AGENT"
            and not is_approved_linked_agency(user, student)
        ):
            raise serializers.ValidationError(
                {
                    "student": (
                        "You can only upload documents for approved linked students."
                    ),
                },
            )
        return student

    def _validate_upload_application(self, application, student):
        if application is None:
            return
        if application.student_id != student.id:
            raise serializers.ValidationError(
                {
                    "application": (
                        "Selected application does not belong to this student."
                    ),
                },
            )
        if application.application_status not in EDITABLE_APPLICATION_STATUSES:
            raise serializers.ValidationError(
                {
                    "application": (
                        "Documents can only be attached to applications in "
                        "draft, ready, or more_info status."
                    ),
                },
            )

    def _build_details_data(self, category, details, student):
        restricted_fields = {
            "verification_status",
            "verified_by",
            "verification_date",
            "verification_remarks",
        }
        if category == Document.DocumentCategory.IDENTITY and (
            restricted_fields.intersection(details)
        ):
            raise serializers.ValidationError(
                {
                    "details": (
                        "Verification information must be entered through "
                        "document review."
                    ),
                },
            )

        if category == Document.DocumentCategory.EDUCATION and not details.get(
            "education_level",
        ):
            raise serializers.ValidationError(
                {"details": "Education documents require an education_level."},
            )

        legacy_levels = {
            Document.DocumentCategory.SECONDARY_EDUCATION: (
                "SECONDARY",
                "Secondary Education documents require education_level SECONDARY.",
            ),
            Document.DocumentCategory.TERTIARY_EDUCATION: (
                "TERTIARY",
                "Tertiary Education documents require education_level TERTIARY.",
            ),
        }
        if category in legacy_levels:
            expected_level, err_msg = legacy_levels[category]
            if details.get("education_level") not in (None, "", expected_level):
                raise serializers.ValidationError({"details": err_msg})

        details_data = {**details, "student": student.id}
        if category in legacy_levels:
            details_data["education_level"] = legacy_levels[category][0]
        elif (
            category == Document.DocumentCategory.IDENTITY
            and not details_data.get("is_primary_identity_document")
            and not student.identity_documents.filter(
                is_primary_identity_document=True,
            ).exists()
        ):
            # Ensure the student's first identity document is marked primary.
            details_data["is_primary_identity_document"] = True
        return details_data

    def validate(self, attrs):
        student = self._resolve_upload_student(attrs)
        self._validate_upload_application(attrs.get("application"), student)
        category = attrs["document_category"]
        details = attrs.get("details", {})

        configuration = self.DETAILS_CONFIG.get(category)
        if configuration is None:
            if details:
                raise serializers.ValidationError(
                    {
                        "details": (
                            "This document category does not support "
                            "structured details."
                        ),
                    },
                )
            self.details_serializer = None
            self.related_field = None
            return attrs

        related_field, serializer_class = configuration
        details_data = self._build_details_data(category, details, student)

        details_serializer = serializer_class(
            data=details_data,
            context=self.context,
        )
        details_serializer.is_valid(raise_exception=True)

        self.details_serializer = details_serializer
        self.related_field = related_field
        return attrs

    def create(self, validated_data):
        validated_data.pop("details", None)

        document = Document(**validated_data)

        try:
            with transaction.atomic():
                # First save the related student-information record.
                if self.details_serializer is not None:
                    related_record = self.details_serializer.save()
                    setattr(document, self.related_field, related_record)

                # Then save the document and uploaded file.
                document.save()

                if document.application_id is not None:
                    ApplicationDocument.objects.get_or_create(
                        application_id=document.application_id,
                        document=document,
                        defaults={
                            "education_record": document.education_record,
                            "category": document.document_category or "",
                            "verification_status": document.verification_status,
                        },
                    )
                    if document.education_record_id is not None:
                        ApplicationEducationRecord.objects.get_or_create(
                            application_id=document.application_id,
                            education_record_id=document.education_record_id,
                        )

        except Exception:
            uploaded_file = document.document_file

            if (
                uploaded_file
                and uploaded_file.name
                and getattr(uploaded_file, "_committed", False)
            ):
                uploaded_file.storage.delete(uploaded_file.name)

            raise

        return document
