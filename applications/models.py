
from django.db import models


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

    # Temporary ID fields (normal integer fields)
    student_id = models.PositiveBigIntegerField(
        null=True,
        blank=True
    )

    university_id = models.PositiveBigIntegerField(
        null=True,
        blank=True
    )

    course_id = models.PositiveBigIntegerField(
        null=True,
        blank=True
    )

    application_number = models.CharField(
        max_length=30,
        unique=True
    )

    intake = models.CharField(
        max_length=100
    )

    application_status = models.CharField(
        max_length=30,
        choices=STATUS_CHOICES,
        default="draft"
    )

    submission_date = models.DateField(
        null=True,
        blank=True
    )

    external_reference = models.CharField(
        max_length=100,
        blank=True
    )

    notes = models.TextField(
        blank=True
    )

    created_at = models.DateTimeField(
        auto_now_add=True
    )

    updated_at = models.DateTimeField(
        auto_now=True
    )

    def __str__(self):
        return self.application_number


class ApplicationStatusHistory(models.Model):

    application = models.ForeignKey(
        Application,
        on_delete=models.CASCADE,
        related_name="status_history"
    )

    previous_status = models.CharField(
        max_length=30,
        blank=True
    )

    new_status = models.CharField(
        max_length=30
    )

    remarks = models.TextField(
        blank=True
    )

    changed_at = models.DateTimeField(
        auto_now_add=True
    )

    def __str__(self):
        return (
            f"{self.application.application_number}"
            f" - {self.new_status}"
        )
