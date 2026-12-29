from pathlib import Path

from django.conf import settings
from django.core.exceptions import ValidationError
from django.core.files.storage import FileSystemStorage
from django.core.validators import FileExtensionValidator
from django.db import models
from django.utils.deconstruct import deconstructible

MAX_DOCUMENT_SIZE = 10 * 1024 * 1024  # 10 MB


@deconstructible
class ProtectedDocumentStorage(FileSystemStorage):
    """Store documents outside public MEDIA_URL, honoring test overrides."""

    def __init__(self):
        super().__init__(base_url="/protected-files/")

    @property
    def base_location(self):
        return getattr(settings, "PROTECTED_MEDIA_ROOT", settings.MEDIA_ROOT)

    @property
    def location(self):
        return str(Path(self.base_location).resolve())


protected_document_storage = ProtectedDocumentStorage()


def validate_document_file_size(file):
    if file.size > MAX_DOCUMENT_SIZE:
        msg = "Document file size cannot exceed 10 MB."
        raise ValidationError(msg)


class Document(models.Model):
    class DocumentCategory(models.TextChoices):
        IDENTITY = "IDENTITY", "Identity"
        ENGLISH_TEST = "ENGLISH_TEST", "English Test"
        EDUCATION = "EDUCATION", "Education"
        SECONDARY_EDUCATION = "SECONDARY_EDUCATION", "Secondary Education"
        TERTIARY_EDUCATION = "TERTIARY_EDUCATION", "Tertiary Education"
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

    student = models.ForeignKey(
        "students.Student",
        on_delete=models.CASCADE,
        related_name="documents",
        null=True,
        blank=True,
    )

    application = models.ForeignKey(
        "applications.Application",
        on_delete=models.SET_NULL,
        related_name="documents",
        null=True,
        blank=True,
    )

    identity_record = models.ForeignKey(
        "students.StudentIdentity",
        on_delete=models.PROTECT,
        related_name="uploaded_documents",
        null=True,
        blank=True,
    )

    english_test_record = models.ForeignKey(
        "students.EnglishTest",
        on_delete=models.PROTECT,
        related_name="uploaded_documents",
        null=True,
        blank=True,
    )

    education_record = models.ForeignKey(
        "students.EducationRecord",
        on_delete=models.PROTECT,
        related_name="uploaded_documents",
        null=True,
        blank=True,
    )

    work_experience_record = models.ForeignKey(
        "students.WorkExperience",
        on_delete=models.PROTECT,
        related_name="uploaded_documents",
        null=True,
        blank=True,
    )

    document_category = models.CharField(
        max_length=30,
        choices=DocumentCategory.choices,
    )
    document_name = models.CharField(max_length=200)
    document_file = models.FileField(
        upload_to="student_documents/%Y/%m/",
        storage=protected_document_storage,
        validators=[
            FileExtensionValidator(allowed_extensions=["pdf", "jpg", "jpeg", "png"]),
            validate_document_file_size,
        ],
    )
    original_filename = models.CharField(max_length=255, blank=True)

    uploaded_at = models.DateTimeField(auto_now_add=True)
    file_size = models.PositiveBigIntegerField(null=True, blank=True)
    expiry_date = models.DateField(null=True, blank=True)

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
    verified_by_agency = models.ForeignKey(
        "agencies.Agency",
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="verified_documents",
    )
    verification_date = models.DateTimeField(null=True, blank=True)
    review_comments = models.TextField(blank=True)

    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-uploaded_at"]

    def __str__(self):
        return f"{self.document_name} (Student: {self.student_id})"

    def save(self, *args, **kwargs):
        if self.document_file:
            self.file_size = self.document_file.size
            if not self.original_filename:
                self.original_filename = Path(self.document_file.name).name
        super().save(*args, **kwargs)
