import re

from django.db import transaction
from django.utils import timezone
from rest_framework import serializers

from educonnect.agencies.models import Agency
from educonnect.agencies.models import get_user_agency

from .models import EducationRecord
from .models import EnglishTest
from .models import Student
from .models import StudentAgencyLink
from .models import StudentIdentity
from .models import WorkExperience
from .models import normalize_identity_number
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
                    {
                        "student": (
                            "You can only manage records for your own student profile."
                        ),
                    },
                )
            attrs["student"] = student_profile
            return attrs

        if user.role == "AGENT":
            student = attrs.get("student", getattr(self.instance, "student", None))
            if not student:
                raise serializers.ValidationError({"student": "Student is required."})
            if not is_approved_linked_agency(user, student):
                raise serializers.ValidationError(
                    {
                        "student": (
                            "You can only manage records for approved linked students."
                        ),
                    },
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
    agency_country = serializers.CharField(source="agency.country", read_only=True)
    agency_city = serializers.CharField(source="agency.city", read_only=True)
    agency_invite_code = serializers.CharField(
        source="agency.invite_code",
        read_only=True,
    )
    agency_status = serializers.CharField(source="agency.status", read_only=True)
    student_name = serializers.SerializerMethodField()
    student_email = serializers.EmailField(
        source="student.email_address",
        read_only=True,
    )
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
            "agency_country",
            "agency_city",
            "agency_invite_code",
            "agency_status",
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
            "agency_country",
            "agency_city",
            "agency_invite_code",
            "agency_status",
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
            msg = "Selected agency is not active."
            raise serializers.ValidationError(msg)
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


PHONE_DIGITS_RE = re.compile(r"^\+?[\d\s().-]{7,25}$")
MIN_PHONE_DIGITS = 7
MAX_PHONE_DIGITS = 15
MIN_BIRTH_YEAR = 1900
PROFILE_REQUIRED_FIELDS = (
    ("first_name", "First name is required."),
    ("last_name", "Last name is required."),
    ("date_of_birth", "Date of birth is required."),
    ("gender", "Gender is required."),
    ("country_of_birth", "Country is required."),
    ("email_address", "Email address is required."),
    ("mobile_number", "Mobile number is required."),
    ("correspondence_address", "Correspondence address is required."),
    ("city", "City is required."),
    ("country", "Country is required."),
    ("applicant_type", "Applicant classification is required."),
    ("citizenship_status", "Citizenship status is required."),
    ("country_of_citizenship", "Country of citizenship is required."),
    ("country_of_current_residence", "Current country of residence is required."),
)
EMERGENCY_CONTACT_FIELDS = (
    (
        "emergency_contact_name",
        "Emergency contact name is required when adding emergency contact details.",
    ),
    (
        "emergency_contact_relationship",
        "Relationship is required when adding emergency contact details.",
    ),
    (
        "emergency_contact_phone_number",
        "Emergency contact phone is required when adding emergency contact details.",
    ),
)


def _is_blank(value) -> bool:
    return value is None or (isinstance(value, str) and not value.strip())


def _validate_phone_value(value: str, label: str) -> str:
    cleaned = (value or "").strip()
    if not cleaned:
        return ""
    digits = re.sub(r"\D", "", cleaned)
    if not PHONE_DIGITS_RE.match(cleaned) or not (
        MIN_PHONE_DIGITS <= len(digits) <= MAX_PHONE_DIGITS
    ):
        msg = f"Enter a valid {label.lower()} (7 to 15 digits)."
        raise serializers.ValidationError(msg)
    return cleaned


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
                msg = "A student profile with this email address already exists."
                raise serializers.ValidationError(msg)
        return cleaned

    def validate_date_of_birth(self, value):
        if value is None:
            return value
        today = timezone.localdate()
        if value >= today:
            msg = "Date of birth must be in the past."
            raise serializers.ValidationError(msg)
        if value.year < MIN_BIRTH_YEAR:
            msg = "Enter a valid date of birth."
            raise serializers.ValidationError(msg)
        return value

    def validate_mobile_number(self, value):
        return _validate_phone_value(value, "mobile number")

    def validate_telephone_number(self, value):
        return _validate_phone_value(value, "telephone number")

    def validate_emergency_contact_phone_number(self, value):
        return _validate_phone_value(value, "emergency contact phone number")

    def _merged_attr(self, attrs, field_name):
        if field_name in attrs:
            return attrs[field_name]
        if self.instance is not None:
            return getattr(self.instance, field_name, None)
        return None

    def _validate_required_profile_fields(self, attrs, errors):
        if not self.partial:
            errors.update(
                {
                    field_name: message
                    for field_name, message in PROFILE_REQUIRED_FIELDS
                    if _is_blank(self._merged_attr(attrs, field_name))
                },
            )
            return
        errors.update(
            {
                field_name: message
                for field_name, message in PROFILE_REQUIRED_FIELDS
                if field_name in attrs and _is_blank(attrs[field_name])
            },
        )

    def _validate_emergency_contact(self, attrs, errors):
        emergency_values = {
            f: self._merged_attr(attrs, f) for f, _ in EMERGENCY_CONTACT_FIELDS
        }
        has_any = any(not _is_blank(v) for v in emergency_values.values())
        if not has_any:
            return
        if self.partial and not any(f in attrs for f, _ in EMERGENCY_CONTACT_FIELDS):
            return
        for field_name, message in EMERGENCY_CONTACT_FIELDS:
            if _is_blank(emergency_values[field_name]):
                errors.setdefault(field_name, message)

    def _validate_english_and_visa(self, attrs, errors, *, allow_minimal: bool):
        applicant_type = self._merged_attr(attrs, "applicant_type")
        english_needed = (
            applicant_type == Student.ApplicantType.INTERNATIONAL
            and self._merged_attr(attrs, "has_taken_english_test") is None
            and not allow_minimal
            and (
                not self.partial
                or "applicant_type" in attrs
                or "has_taken_english_test" in attrs
            )
        )
        if english_needed:
            errors.setdefault(
                "has_taken_english_test",
                (
                    "Please specify whether an international applicant has taken "
                    "an English test."
                ),
            )

        citizenship_status = (
            self._merged_attr(attrs, "citizenship_status") or ""
        ).strip()
        current_visa_type = (
            self._merged_attr(attrs, "current_visa_type") or ""
        ).strip()
        visa_grant_number = (
            self._merged_attr(attrs, "visa_grant_number") or ""
        ).strip()
        visa_expiry_date = self._merged_attr(attrs, "visa_expiry_date")

        visa_fields = (
            "citizenship_status",
            "current_visa_type",
            "visa_grant_number",
            "visa_expiry_date",
        )
        visa_required = citizenship_status == "Temporary Visa Holder" or bool(
            current_visa_type or visa_grant_number or visa_expiry_date,
        )
        if visa_required and (not self.partial or any(k in attrs for k in visa_fields)):
            if not current_visa_type:
                errors.setdefault(
                    "current_visa_type",
                    "Current visa type is required when holding or entering a visa.",
                )
            if visa_expiry_date is None:
                errors.setdefault(
                    "visa_expiry_date",
                    "Visa expiry date is required when holding or entering a visa.",
                )

        dob = self._merged_attr(attrs, "date_of_birth")
        if dob and visa_expiry_date and visa_expiry_date <= dob:
            errors.setdefault(
                "visa_expiry_date",
                "Visa expiry date must be after date of birth.",
            )

    def validate(self, attrs):
        allow_minimal = bool(self.context.get("allow_minimal_onboard"))
        errors = {}
        if not allow_minimal:
            self._validate_required_profile_fields(attrs, errors)
        self._validate_emergency_contact(attrs, errors)
        self._validate_english_and_visa(attrs, errors, allow_minimal=allow_minimal)
        if errors:
            raise serializers.ValidationError(errors)
        return attrs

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
        return obj.agency_links.filter(
            status=StudentAgencyLink.Status.APPROVED,
        ).exists()

    def get_has_primary_identity(self, obj):
        return (
            obj.identity_documents.exists()
            or obj.documents.filter(document_category="IDENTITY").exists()
        )

    def get_profile_checklist(self, obj):
        has_personal = bool(
            (obj.first_name or "").strip()
            and (obj.last_name or "").strip()
            and obj.date_of_birth is not None
            and (obj.gender or "").strip()
            and (obj.country_of_birth or "").strip(),
        )
        has_contact = bool(
            (obj.email_address or "").strip()
            and (obj.mobile_number or "").strip()
            and (obj.correspondence_address or "").strip()
            and (obj.city or "").strip()
            and (obj.country or "").strip(),
        )
        visa_ok = obj.citizenship_status != "Temporary Visa Holder" or (
            bool((obj.current_visa_type or "").strip())
            and obj.visa_expiry_date is not None
        )
        english_flag_ok = (
            obj.applicant_type != Student.ApplicantType.INTERNATIONAL
            or obj.has_taken_english_test is not None
        )
        has_citizenship = bool(
            (obj.applicant_type or "").strip()
            and (obj.citizenship_status or "").strip()
            and (obj.country_of_citizenship or "").strip()
            and (obj.country_of_current_residence or "").strip()
            and visa_ok
            and english_flag_ok,
        )
        has_identity = (
            obj.identity_documents.exists()
            or obj.documents.filter(document_category="IDENTITY").exists()
        )
        has_english = obj.english_tests.exists()
        has_education = obj.education_records.exists()
        has_documents = obj.documents.exists()
        has_identity_doc = has_identity
        has_education_doc = (
            has_education
            or obj.documents.filter(
                document_category__in=[
                    "EDUCATION",
                    "SECONDARY_EDUCATION",
                    "TERTIARY_EDUCATION",
                ],
            ).exists()
        )
        has_verified_document = obj.documents.filter(
            verification_status="VERIFIED",
        ).exists()
        return {
            "profile": has_personal and has_contact and has_citizenship,
            "identity": has_identity,
            "identity_document": has_identity_doc,
            "english_tests": has_english,
            "education": has_education,
            "education_document": has_education_doc,
            "documents": has_documents,
            "verified_document": has_verified_document,
        }


class StudentIdentitySerializer(
    _StudentOwnedSerializerMixin,
    serializers.ModelSerializer,
):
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
            (
                attrs.get("document_type", getattr(self.instance, "document_type", ""))
                or ""
            )
            .strip()
            .upper()
        )
        issuing_country = (
            attrs.get("issuing_country", getattr(self.instance, "issuing_country", ""))
            or ""
        ).strip()
        doc_number = normalize_identity_number(
            attrs.get("document_number", getattr(self.instance, "document_number", "")),
        )

        if not doc_type:
            raise serializers.ValidationError(
                {"document_type": "Document type is required."},
            )
        if not doc_number:
            raise serializers.ValidationError(
                {"document_number": "Document number is required."},
            )
        if doc_type == "PASSPORT" and not issuing_country:
            raise serializers.ValidationError(
                {"issuing_country": "Issuing country is required for a passport."},
            )

        dob_on_doc = attrs.get(
            "date_of_birth_on_document",
            getattr(self.instance, "date_of_birth_on_document", None),
        )
        if dob_on_doc and dob_on_doc >= timezone.localdate():
            raise serializers.ValidationError(
                {
                    "date_of_birth_on_document": (
                        "Date of birth on document must be in the past."
                    ),
                },
            )

        issue_date = attrs.get(
            "document_issue_date",
            getattr(self.instance, "document_issue_date", None),
        )
        expiry_date = attrs.get(
            "document_expiry_date",
            getattr(self.instance, "document_expiry_date", None),
        )
        if issue_date and expiry_date and expiry_date <= issue_date:
            raise serializers.ValidationError(
                {
                    "document_expiry_date": (
                        "Document expiry date must be after issue date."
                    ),
                },
            )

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
        attrs = self._resolve_student_for_request(attrs)
        test_type = (
            attrs.get(
                "english_test_type",
                getattr(self.instance, "english_test_type", ""),
            )
            or ""
        ).strip()
        if not test_type:
            raise serializers.ValidationError(
                {"english_test_type": "English test type is required."},
            )
        attrs["english_test_type"] = test_type

        test_date = attrs.get("test_date", getattr(self.instance, "test_date", None))
        if test_date and test_date > timezone.localdate():
            raise serializers.ValidationError(
                {"test_date": "Test date cannot be in the future."},
            )

        for score_field in (
            "overall_score",
            "listening_score",
            "reading_score",
            "writing_score",
            "speaking_score",
        ):
            score_val = attrs.get(score_field)
            if score_val is not None and score_val < 0:
                raise serializers.ValidationError(
                    {score_field: "Score cannot be negative."},
                )
        return attrs


class EducationRecordSerializer(
    _StudentOwnedSerializerMixin,
    serializers.ModelSerializer,
):
    student = serializers.PrimaryKeyRelatedField(
        queryset=Student.objects.all(),
        required=False,
    )

    class Meta:
        model = EducationRecord
        fields = "__all__"
        read_only_fields = ("id", "created_at", "updated_at")

    SECONDARY_LEVELS = {
        EducationRecord.EducationLevel.SECONDARY,
        EducationRecord.EducationLevel.SSLC,
        EducationRecord.EducationLevel.HIGHER_SECONDARY,
    }
    TERTIARY_LEVELS = {
        EducationRecord.EducationLevel.CERTIFICATE,
        EducationRecord.EducationLevel.DIPLOMA,
        EducationRecord.EducationLevel.UNDERGRADUATE,
        EducationRecord.EducationLevel.POSTGRADUATE,
        EducationRecord.EducationLevel.DOCTORAL,
        EducationRecord.EducationLevel.TERTIARY,
    }

    def _validate_institution_fields(self, level, school_name, institution_name):
        if not level:
            raise serializers.ValidationError(
                {"education_level": "Education level is required."},
            )
        if level in self.SECONDARY_LEVELS and not school_name:
            raise serializers.ValidationError(
                {"school_name": "School name is required."},
            )
        if level in self.TERTIARY_LEVELS and not institution_name:
            raise serializers.ValidationError(
                {"institution_name": "Institution name is required."},
            )
        if level == EducationRecord.EducationLevel.OTHER and not (
            institution_name or school_name
        ):
            raise serializers.ValidationError(
                {"institution_name": "Institution or school name is required."},
            )

    def validate(self, attrs):
        attrs = self._resolve_student_for_request(attrs)
        level = attrs.get(
            "education_level",
            getattr(self.instance, "education_level", ""),
        )
        school_name = (
            attrs.get("school_name", getattr(self.instance, "school_name", "")) or ""
        ).strip()
        institution_name = (
            attrs.get(
                "institution_name",
                getattr(self.instance, "institution_name", ""),
            )
            or ""
        ).strip()
        qualification = (
            attrs.get(
                "qualification_name",
                getattr(self.instance, "qualification_name", ""),
            )
            or ""
        ).strip()

        if "school_name" in attrs:
            attrs["school_name"] = school_name
        if "institution_name" in attrs:
            attrs["institution_name"] = institution_name
        if "qualification_name" in attrs:
            attrs["qualification_name"] = qualification

        if level in self.SECONDARY_LEVELS and not school_name and institution_name:
            school_name = institution_name
            attrs["school_name"] = school_name

        self._validate_institution_fields(level, school_name, institution_name)
        if not qualification:
            raise serializers.ValidationError(
                {"qualification_name": "Qualification is required."},
            )

        start_date = attrs.get("start_date", getattr(self.instance, "start_date", None))
        completion_date = attrs.get(
            "completion_date",
            getattr(self.instance, "completion_date", None),
        )
        if start_date and completion_date and completion_date < start_date:
            raise serializers.ValidationError(
                {
                    "completion_date": (
                        "Completion date cannot be earlier than start date."
                    ),
                },
            )
        return attrs


class WorkExperienceSerializer(
    _StudentOwnedSerializerMixin,
    serializers.ModelSerializer,
):
    student = serializers.PrimaryKeyRelatedField(
        queryset=Student.objects.all(),
        required=False,
    )

    class Meta:
        model = WorkExperience
        fields = "__all__"
        read_only_fields = ("id", "created_at", "updated_at")

    def validate(self, attrs):
        attrs = self._resolve_student_for_request(attrs)
        employer = (
            attrs.get(
                "employer_company_name",
                getattr(self.instance, "employer_company_name", ""),
            )
            or ""
        ).strip()
        job_title = (
            attrs.get("job_title", getattr(self.instance, "job_title", "")) or ""
        ).strip()
        if not employer:
            raise serializers.ValidationError(
                {"employer_company_name": "Employer / company name is required."},
            )
        if not job_title:
            raise serializers.ValidationError({"job_title": "Job title is required."})
        attrs["employer_company_name"] = employer
        attrs["job_title"] = job_title

        currently_employed = attrs.get(
            "currently_employed",
            getattr(self.instance, "currently_employed", False),
        )
        if currently_employed:
            attrs["end_date"] = None

        start_date = attrs.get("start_date", getattr(self.instance, "start_date", None))
        end_date = attrs.get("end_date", getattr(self.instance, "end_date", None))
        if start_date and end_date and end_date < start_date:
            raise serializers.ValidationError(
                {"end_date": "End date cannot be earlier than start date."},
            )
        return attrs
