
from django.db import models

from educonnect.universities.models import University


class Department(models.Model):

    class Status(models.TextChoices):
        ACTIVE = "ACTIVE", "Active"
        INACTIVE = "INACTIVE", "Inactive"

    # Connect each department to its university
    university = models.ForeignKey(
        University,
        on_delete=models.CASCADE,
        related_name="departments",
    )

    name = models.CharField(max_length=150)

    code = models.CharField(max_length=20)

    description = models.TextField(blank=True)

    status = models.CharField(
        max_length=20,
        choices=Status.choices,
        default=Status.ACTIVE,
    )

    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["name"]
        constraints = [
            models.UniqueConstraint(
                fields=["university", "name"],
                name="unique_department_name_per_university",
            ),
            models.UniqueConstraint(
                fields=["university", "code"],
                name="unique_department_code_per_university",
            ),
        ]

    def __str__(self):
        return f"{self.name} - {self.university.name}"
