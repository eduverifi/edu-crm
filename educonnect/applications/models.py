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
