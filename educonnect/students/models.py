
import re

from django.conf import settings
from django.db import models
from django.db.models.functions import Lower


def normalize_identity_number(value: str) -> str:
    """Normalize passport/identity numbers (uppercase, no whitespace) for duplicate detection."""
    return re.sub(r"\s+", "", (value or "")).upper()


class Student(models.Model):
    """
    Stores student personal, contact, citizenship
    and admission-related profile information.
    """

    class ApplicantType(models.TextChoices):
        DOMESTIC = "DOMESTIC", "Domestic"
        INTERNATIONAL = "INTERNATIONAL", "International"

    class PreferredContactMethod(models.TextChoices):
        EMAIL = "EMAIL", "Email"
        PHONE = "PHONE", "Phone"
        SMS = "SMS", "SMS"

    # Link student profile to student login account
    user = models.OneToOneField(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="student_profile",
    )

    # 1. Personal Information
    title = models.CharField(max_length=20, blank=True)
    first_name = models.CharField(max_length=100)
    middle_name = models.CharField(max_length=100, blank=True)
    last_name = models.CharField(max_length=100, blank=True)
    date_of_birth = models.DateField(null=True, blank=True)
    gender = models.CharField(max_length=30, blank=True)
    nationality = models.CharField(max_length=100, blank=True)
    country_of_birth = models.CharField(max_length=100, blank=True)
    place_of_birth = models.CharField(max_length=150, blank=True)

    # 2. Contact Information
    email_address = models.EmailField(blank=True)
    mobile_number = models.CharField(max_length=25, blank=True)
    telephone_number = models.CharField(max_length=25, blank=True)

    preferred_contact_method = models.CharField(
        max_length=10,
        choices=PreferredContactMethod.choices,
        blank=True,
    )

    correspondence_address = models.TextField(blank=True)
    city = models.CharField(max_length=100, blank=True)
    state = models.CharField(max_length=100, blank=True)
    postcode = models.CharField(max_length=20, blank=True)
    country = models.CharField(max_length=100, blank=True)
    permanent_home_address = models.TextField(blank=True)

    emergency_contact_name = models.CharField(max_length=150, blank=True)
    emergency_contact_relationship = models.CharField(
        max_length=100,
        blank=True,
    )
    emergency_contact_phone_number = models.CharField(
        max_length=25,
        blank=True,
    )

    # 3. Applicant Classification and Citizenship
    applicant_type = models.CharField(
        max_length=15,
        choices=ApplicantType.choices,
        blank=True,
    )
    citizenship_status = models.CharField(max_length=100, blank=True)
    country_of_citizenship = models.CharField(max_length=100, blank=True)
    country_of_current_residence = models.CharField(
        max_length=100,
        blank=True,
    )
    current_visa_type = models.CharField(max_length=100, blank=True)
    visa_grant_number = models.CharField(max_length=100, blank=True)
    visa_expiry_date = models.DateField(null=True, blank=True)

    # 4. English Language Test Indicator
    has_taken_english_test = models.BooleanField(
        null=True,
        blank=True,
    )

    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-created_at"]
        constraints = [
            models.UniqueConstraint(
                Lower("email_address"),
                condition=~models.Q(email_address=""),
                name="uniq_student_email_ci",
            ),
        ]

    def __str__(self):
        return f"{self.first_name} {self.last_name}".strip()


class StudentIdentity(models.Model):
    """
    Stores multiple identity documents for a student.
    """

    class VerificationStatus(models.TextChoices):
        PENDING = "PENDING", "Pending"
        VERIFIED = "VERIFIED", "Verified"
        REJECTED = "REJECTED", "Rejected"

    student = models.ForeignKey(
        Student,
        on_delete=models.CASCADE,
        related_name="identity_documents",
    )

    document_type = models.CharField(max_length=100)
    document_number = models.CharField(max_length=100)
    issuing_country = models.CharField(max_length=100, blank=True)
    full_name_on_document = models.CharField(max_length=200, blank=True)

    date_of_birth_on_document = models.DateField(
        null=True,
        blank=True,
    )
    document_issue_date = models.DateField(null=True, blank=True)
    document_expiry_date = models.DateField(null=True, blank=True)

    is_primary_identity_document = models.BooleanField(default=False)

    verification_status = models.CharField(
        max_length=10,
        choices=VerificationStatus.choices,
        default=VerificationStatus.PENDING,
    )

    verified_by = models.CharField(max_length=150, blank=True)
    verification_date = models.DateTimeField(null=True, blank=True)
    verification_remarks = models.TextField(blank=True)

    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=["student"],
                condition=models.Q(
                    is_primary_identity_document=True
                ),
                name="uniq_primary_identity_per_student",
            ),
            models.UniqueConstraint(
                Lower("document_type"),
                Lower("issuing_country"),
                Lower("document_number"),
                name="uniq_identity_type_country_number_ci",
            ),
        ]

    def save(self, *args, **kwargs):
        self.document_type = (self.document_type or "").strip().upper()
        self.issuing_country = (self.issuing_country or "").strip()
        self.document_number = normalize_identity_number(self.document_number)
        super().save(*args, **kwargs)

    def __str__(self):
        return f"{self.document_type} - {self.student}"


class EnglishTest(models.Model):
    """
    Stores multiple English language test attempts per student.
    """

    student = models.ForeignKey(
        Student,
        on_delete=models.CASCADE,
        related_name="english_tests",
    )

    english_test_type = models.CharField(max_length=100)
    test_date = models.DateField(null=True, blank=True)

    test_registration_reference_number = models.CharField(
        max_length=150,
        blank=True,
    )

    overall_score = models.DecimalField(
        max_digits=6,
        decimal_places=2,
        null=True,
        blank=True,
    )
    listening_score = models.DecimalField(
        max_digits=6,
        decimal_places=2,
        null=True,
        blank=True,
    )
    reading_score = models.DecimalField(
        max_digits=6,
        decimal_places=2,
        null=True,
        blank=True,
    )
    writing_score = models.DecimalField(
        max_digits=6,
        decimal_places=2,
        null=True,
        blank=True,
    )
    speaking_score = models.DecimalField(
        max_digits=6,
        decimal_places=2,
        null=True,
        blank=True,
    )

    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    def __str__(self):
        return f"{self.english_test_type} - {self.student}"


class EducationRecord(models.Model):
    """
    Stores secondary and tertiary education records.
    """

    class EducationLevel(models.TextChoices):
        SSLC = "SSLC", "SSLC"
        HIGHER_SECONDARY = "HIGHER_SECONDARY", "Higher Secondary"
        SECONDARY = "SECONDARY", "Secondary / High School"
        CERTIFICATE = "CERTIFICATE", "Certificate"
        DIPLOMA = "DIPLOMA", "Diploma"
        UNDERGRADUATE = "UNDERGRADUATE", "Undergraduate"
        POSTGRADUATE = "POSTGRADUATE", "Postgraduate"
        DOCTORAL = "DOCTORAL", "Doctoral"
        TERTIARY = "TERTIARY", "University / Tertiary"
        OTHER = "OTHER", "Other"

    student = models.ForeignKey(
        Student,
        on_delete=models.CASCADE,
        related_name="education_records",
    )

    education_level = models.CharField(
        max_length=25,
        choices=EducationLevel.choices,
    )

    # Secondary / High School Education
    country_of_study = models.CharField(max_length=100, blank=True)
    school_name = models.CharField(max_length=200, blank=True)

    # University / Tertiary Education
    institution_name = models.CharField(max_length=200, blank=True)
    institution_country = models.CharField(max_length=100, blank=True)

    # Common Education Details
    qualification_name = models.CharField(max_length=200, blank=True)
    board_university = models.CharField(max_length=200, blank=True)
    registration_number = models.CharField(max_length=100, blank=True)
    field_of_study = models.CharField(max_length=150, blank=True)

    start_date = models.DateField(null=True, blank=True)
    completed_status = models.BooleanField(null=True, blank=True)
    completion_date = models.DateField(null=True, blank=True)

    grade_percentage_score = models.CharField(
        max_length=100,
        blank=True,
    )

    gpa_cgpa_final_grade = models.CharField(
        max_length=100,
        blank=True,
    )

    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    def __str__(self):
        return f"{self.qualification_name} - {self.student}"


class WorkExperience(models.Model):
    """
    Stores multiple work experience records per student.
    """

    student = models.ForeignKey(
        Student,
        on_delete=models.CASCADE,
        related_name="work_experiences",
    )

    employer_company_name = models.CharField(max_length=200)
    job_title = models.CharField(max_length=150)
    country_of_employment = models.CharField(max_length=100, blank=True)
    employment_type = models.CharField(max_length=100, blank=True)

    start_date = models.DateField(null=True, blank=True)
    end_date = models.DateField(null=True, blank=True)
    currently_employed = models.BooleanField(default=False)

    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    def __str__(self):
        return f"{self.job_title} - {self.student}"


class StudentAgencyLink(models.Model):
    """Stores student-consented links to advisory agencies (AGENT users)."""

    class Status(models.TextChoices):
        PENDING = "PENDING", "Pending"
        APPROVED = "APPROVED", "Approved"
        REJECTED = "REJECTED", "Rejected"
        REVOKED = "REVOKED", "Revoked"

    student = models.ForeignKey(
        Student,
        on_delete=models.CASCADE,
        related_name="agency_links",
    )
    agency = models.ForeignKey(
        "agencies.Agency",
        on_delete=models.CASCADE,
        related_name="student_links",
    )
    status = models.CharField(
        max_length=20,
        choices=Status.choices,
        default=Status.PENDING,
    )
    allow_submit_on_behalf = models.BooleanField(default=False)
    initiated_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="initiated_agency_links",
    )
    responded_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-created_at"]
        constraints = [
            models.UniqueConstraint(
                fields=["student", "agency"],
                name="uniq_student_agency_link",
            ),
        ]

    def __str__(self):
        return f"{self.student} <-> {self.agency} ({self.status})"
