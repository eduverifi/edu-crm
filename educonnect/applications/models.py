import uuid

from django.conf import settings
from django.db import models
from django.utils import timezone


def generate_application_number():
    year = timezone.now().year
    token = uuid.uuid4().hex[:6].upper()
    return f"APP-{year}-{token}"


class Application(models.Model):
    STATUS_CHOICES = [
        ("draft", "Draft"),
        ("ready", "Ready for Submission"),
        ("submitted", "Submitted"),
        ("under_review", "Under Review"),
        ("waitlisted", "Waitlisted"),
        ("accepted", "Accepted"),
        ("rejected", "Rejected"),
        ("more_info", "More Information Required"),
    ]

    SUBMISSION_METHOD_CHOICES = [
        ("PORTAL", "University Portal"),
        ("EMAIL", "Email"),
        ("AGENT_PORTAL", "Agent Portal"),
        ("DIRECT", "Direct"),
        ("OTHER", "Other"),
    ]

    student = models.ForeignKey(
        "students.Student",
        on_delete=models.CASCADE,
        related_name="applications",
        null=True,
        blank=True,
    )
    university = models.ForeignKey(
        "universities.University",
        on_delete=models.PROTECT,
        related_name="applications",
        null=True,
        blank=True,
    )
    course = models.ForeignKey(
        "courses.Course",
        on_delete=models.PROTECT,
        related_name="applications",
        null=True,
        blank=True,
    )
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="created_applications",
    )
    agency = models.ForeignKey(
        "agencies.Agency",
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="applications",
    )
    awaiting_student_confirmation = models.BooleanField(default=False)
    submit_requested_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="submit_requested_applications",
    )
    submit_requested_at = models.DateTimeField(null=True, blank=True)
    submit_confirmed_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="submit_confirmed_applications",
    )
    submit_confirmed_at = models.DateTimeField(null=True, blank=True)

    application_number = models.CharField(
        max_length=30,
        unique=True,
        blank=True,
    )
    intake = models.CharField(max_length=100)
    application_status = models.CharField(
        max_length=30,
        choices=STATUS_CHOICES,
        default="draft",
    )
    submission_method = models.CharField(
        max_length=30,
        choices=SUBMISSION_METHOD_CHOICES,
        blank=True,
    )
    submission_date = models.DateField(null=True, blank=True)
    external_reference = models.CharField(max_length=100, blank=True)
    notes = models.TextField(blank=True)

    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-created_at"]
        constraints = [
            models.UniqueConstraint(
                fields=["student", "course", "intake"],
                name="unique_student_course_intake",
            ),
        ]

    def save(self, *args, **kwargs):
        if not self.application_number:
            candidate = generate_application_number()
            while Application.objects.filter(application_number=candidate).exists():
                candidate = generate_application_number()
            self.application_number = candidate
        super().save(*args, **kwargs)

    def __str__(self):
        return self.application_number


class ApplicationStatusHistory(models.Model):
    application = models.ForeignKey(
        Application,
        on_delete=models.CASCADE,
        related_name="status_history",
    )
    previous_status = models.CharField(max_length=30, blank=True)
    new_status = models.CharField(max_length=30)
    changed_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="application_status_changes",
    )
    changed_by_agency = models.ForeignKey(
        "agencies.Agency",
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="application_status_changes",
    )
    remarks = models.TextField(blank=True)
    changed_at = models.DateTimeField(auto_now_add=True)

    def __str__(self):
        return f"{self.application.application_number} - {self.new_status}"


class ApplicationDocument(models.Model):
    """Links a profile Document to an Application without duplicating the stored file."""

    class VerificationStatus(models.TextChoices):
        PENDING = "PENDING", "Pending"
        VERIFIED = "VERIFIED", "Verified"
        REJECTED = "REJECTED", "Rejected"

    application = models.ForeignKey(
        Application,
        on_delete=models.CASCADE,
        related_name="application_documents",
    )
    document = models.ForeignKey(
        "documents.Document",
        on_delete=models.CASCADE,
        related_name="application_attachments",
    )
    education_record = models.ForeignKey(
        "students.EducationRecord",
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="application_document_links",
    )
    category = models.CharField(max_length=30, blank=True, default="")
    requirement_key = models.CharField(max_length=50, blank=True, default="")
    verification_status = models.CharField(
        max_length=10,
        choices=VerificationStatus.choices,
        default=VerificationStatus.PENDING,
    )
    review_comments = models.TextField(blank=True, default="")
    verified_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="verified_application_documents",
    )
    verified_by_agency = models.ForeignKey(
        "agencies.Agency",
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="verified_application_documents",
    )
    verified_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-created_at"]
        constraints = [
            models.UniqueConstraint(
                fields=["application", "document"],
                name="uniq_app_document_attachment",
            ),
        ]

    def __str__(self):
        return f"{self.application.application_number} -> {self.document.document_name}"


class ApplicationEducationRecord(models.Model):
    """Stores student EducationRecord selections linked to a specific Application."""

    application = models.ForeignKey(
        Application,
        on_delete=models.CASCADE,
        related_name="selected_educations",
    )
    education_record = models.ForeignKey(
        "students.EducationRecord",
        on_delete=models.CASCADE,
        related_name="application_selections",
    )
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["created_at"]
        constraints = [
            models.UniqueConstraint(
                fields=["application", "education_record"],
                name="uniq_app_education_record",
            ),
        ]

    def __str__(self):
        return f"{self.application.application_number} -> {self.education_record_id}"
