from django.conf import settings
from django.db import models
from django.core.exceptions import ValidationError
from django.core.validators import FileExtensionValidator


MAX_DOCUMENT_SIZE = 10 * 1024 * 1024  # 10 MB


def validate_document_file_size(file):
    if file.size > MAX_DOCUMENT_SIZE:
        raise ValidationError(
            "Document file size cannot exceed 10 MB."
        )

class Document(models.Model):

    class DocumentCategory(models.TextChoices):
        IDENTITY = "IDENTITY", "Identity"
        ENGLISH_TEST = "ENGLISH_TEST", "English Test"
        SECONDARY_EDUCATION = (
            "SECONDARY_EDUCATION",
            "Secondary Education",
        )
        TERTIARY_EDUCATION = (
            "TERTIARY_EDUCATION",
            "Tertiary Education",
        )
        WORK_EXPERIENCE = "WORK_EXPERIENCE", "Work Experience"
        SUPPORTING = "SUPPORTING", "Supporting Documents"
        ADDITIONAL_SUPPORTING = (
            "ADDITIONAL_SUPPORTING",
            "Additional Supporting Documents",
        )
        OTHER = "OTHER", "Other"

    class VerificationStatus(models.TextChoices):
        PENDING = "PENDING", "Pending"
        VERIFIED = "VERIFIED", "Verified"
        REJECTED = "REJECTED", "Rejected"

    # Temporary relationships
    # These will become ForeignKeys after teammate integration.

    student = models.PositiveBigIntegerField(
        db_column="student_id",
        null=True,
        blank=True,
    )

    application = models.PositiveBigIntegerField(
        db_column="application_id",
        null=True,
        blank=True,
    )

    # Document information

    document_category = models.CharField(
        max_length=30,
        choices=DocumentCategory.choices,
    )

    document_name = models.CharField(max_length=200)

    document_file = models.FileField(
        upload_to="student_documents/%Y/%m/",
        validators=[
            FileExtensionValidator(
                allowed_extensions=["pdf", "jpg", "jpeg", "png"],
            ),
            validate_document_file_size,
        ],
    )

    uploaded_at = models.DateTimeField(auto_now_add=True)

    file_size = models.PositiveBigIntegerField(
        null=True,
        blank=True,
    )

    expiry_date = models.DateField(
        null=True,
        blank=True,
    )

    # Document verification

    verification_status = models.CharField(
        max_length=10,
        choices=VerificationStatus.choices,
        default=VerificationStatus.PENDING,
    )

    verified_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="verified_documents",
    )

    verification_date = models.DateTimeField(
        null=True,
        blank=True,
    )

    review_comments = models.TextField(blank=True)

    created_at = models.DateTimeField(auto_now_add=True)

    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-uploaded_at"]

    def __str__(self):
        return (
            f"{self.document_name} "
            f"(Student ID: {self.student})"
        )

    def save(self, *args, **kwargs):
        if self.document_file:
            self.file_size = self.document_file.size

        super().save(*args, **kwargs)