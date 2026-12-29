from django.db import models
from django.db.models import F
from django.db.models import Q

from educonnect.departments.models import Department


class Course(models.Model):
    class Status(models.TextChoices):
        ACTIVE = "ACTIVE", "Active"
        INACTIVE = "INACTIVE", "Inactive"

    class QualificationLevel(models.TextChoices):
        CERTIFICATE = "Certificate", "Certificate"
        DIPLOMA = "Diploma", "Diploma"
        UNDERGRADUATE = "Undergraduate", "Undergraduate"
        POSTGRADUATE = "Postgraduate", "Postgraduate"
        DOCTORAL = "Doctoral", "Doctoral"
        OTHER = "Other", "Other"

    class DurationUnit(models.TextChoices):
        MONTHS = "Months", "Months"
        YEARS = "Years", "Years"

    class StudyMode(models.TextChoices):
        FULL_TIME = "Full-time", "Full-time"
        PART_TIME = "Part-time", "Part-time"

    class DeliveryMode(models.TextChoices):
        ON_CAMPUS = "On-campus", "On-campus"
        ONLINE = "Online", "Online"
        HYBRID = "Hybrid", "Hybrid"

    # Course primary key
    course_id = models.BigAutoField(primary_key=True)

    # Connect course to its department
    department = models.ForeignKey(
        Department,
        on_delete=models.CASCADE,
        related_name="courses",
    )

    course_code = models.CharField(
        max_length=30,
        blank=True,
        default="",
    )

    course_name = models.CharField(max_length=150)

    qualification_level = models.CharField(
        max_length=30,
        choices=QualificationLevel.choices,
        blank=True,
        default="",
    )

    degree_type = models.CharField(
        max_length=120,
        blank=True,
        default="",
    )

    course_duration = models.PositiveIntegerField(
        null=True,
        blank=True,
    )

    duration_unit = models.CharField(
        max_length=20,
        choices=DurationUnit.choices,
        blank=True,
        default="",
    )

    study_mode = models.CharField(
        max_length=20,
        choices=StudyMode.choices,
        blank=True,
        default="",
    )

    delivery_mode = models.CharField(
        max_length=20,
        choices=DeliveryMode.choices,
        blank=True,
        default="",
    )

    medium_of_instruction = models.CharField(
        max_length=100,
        blank=True,
        default="",
    )

    course_description = models.TextField(
        blank=True,
        default="",
    )

    course_details = models.TextField(  # noqa: DJ001
        blank=True,
        null=True,
    )

    seat_available = models.IntegerField(default=0)

    application_start_date = models.DateField()

    application_end_date = models.DateField()

    intake = models.CharField(max_length=100, blank=True, default="")

    status = models.CharField(
        max_length=30,
        choices=Status.choices,
        default=Status.ACTIVE,
    )

    class Meta:
        ordering = ["course_name"]
        constraints = [
            models.CheckConstraint(
                condition=Q(seat_available__gte=0),
                name="course_seats_nonnegative",
            ),
            models.CheckConstraint(
                condition=Q(
                    application_end_date__gte=F("application_start_date"),
                ),
                name="course_application_dates_valid",
            ),
            models.CheckConstraint(
                condition=Q(course_duration__isnull=True) | Q(course_duration__gt=0),
                name="course_duration_positive",
            ),
            models.UniqueConstraint(
                fields=["department", "course_code"],
                condition=~Q(course_code=""),
                name="unique_course_code_per_department",
            ),
        ]

    def __str__(self):
        return self.course_name

    @property
    def effective_intake(self) -> str:
        if (self.intake or "").strip():
            return self.intake.strip()
        if self.application_start_date:
            return self.application_start_date.strftime("%B %Y")
        return ""
