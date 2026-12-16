
from typing import ClassVar

from django.contrib.auth.models import AbstractUser
from django.db import models
from django.urls import reverse
from django.utils.translation import gettext_lazy as _

from .managers import UserManager


class User(AbstractUser):
    """
    Custom User model for EduConnect.

    Supports Agency, Student, University and Admin roles.
    """

    class Role(models.TextChoices):
        AGENT = "AGENT", "Agency"
        STUDENT = "STUDENT", "Student"
        UNIVERSITY = "UNIVERSITY", "University"
        ADMIN = "ADMIN", "Admin"

    # User role
    role = models.CharField(
        max_length=10,
        choices=Role.choices,
        default=Role.STUDENT,
    )

    name = models.CharField(_("Name of User"), blank=True, max_length=255)
    first_name = None  # type: ignore[assignment]
    last_name = None  # type: ignore[assignment]
    username = None  # type: ignore[assignment]

    email = models.EmailField(_("email address"), unique=True)
    deactivation_reason = models.TextField(blank=True, default="")
    deactivated_at = models.DateTimeField(null=True, blank=True)
    deactivated_by = models.ForeignKey(
        "self",
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="deactivated_users",
    )

    USERNAME_FIELD = "email"
    REQUIRED_FIELDS = []

    objects: ClassVar[UserManager] = UserManager()

    def get_absolute_url(self) -> str:
        """Return the URL for the user's detail page."""
        return reverse("users:detail", kwargs={"pk": self.id})

    def __str__(self):
        return f"{self.name} ({self.role})"
