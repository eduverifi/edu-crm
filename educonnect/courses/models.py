
from django.db import models
from django.db.models import F, Q

from educonnect.departments.models import Department


class Course(models.Model):

    class Status(models.TextChoices):
        ACTIVE = "ACTIVE", "Active"
        INACTIVE = "INACTIVE", "Inactive"

    # Course primary key
    course_id = models.BigAutoField(primary_key=True)

    # Connect course to its department
    department = models.ForeignKey(
        Department,
        on_delete=models.CASCADE,
        related_name="courses",
    )

    course_name = models.CharField(max_length=150)

    course_details = models.TextField(
        blank=True,
        null=True,
    )

    seat_available = models.IntegerField(default=0)

    application_start_date = models.DateField()

    application_end_date = models.DateField()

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
                    application_end_date__gte=F("application_start_date")
                ),
                name="course_application_dates_valid",
            ),
        ]

    def __str__(self):
        return self.course_name
