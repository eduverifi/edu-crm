
from django.conf import settings
from django.db import models

from .validators import validate_accreditation_certificate
from .validators import validate_established_year
from .validators import validate_university_brochure
from .validators import validate_university_image


class University(models.Model):

    class Status(models.TextChoices):
        PENDING = "PENDING", "Pending"
        ACTIVE = "ACTIVE", "Active"
        SUSPENDED = "SUSPENDED", "Suspended"

    class InstitutionType(models.TextChoices):
        PUBLIC_UNIVERSITY = "Public University", "Public University"
        PRIVATE_UNIVERSITY = "Private University", "Private University"
        DEEMED_UNIVERSITY = "Deemed University", "Deemed University"
        AUTONOMOUS_INSTITUTION = "Autonomous Institution", "Autonomous Institution"
        OTHER = "Other", "Other"

    # Connect university to its login account
    user = models.OneToOneField(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        related_name="university_profile",
    )

    name = models.CharField(max_length=255)
    logo = models.ImageField(
        upload_to="universities/logos/%Y/%m/",
        blank=True,
        default="",
        validators=[validate_university_image],
    )
    institution_type = models.CharField(
        max_length=50,
        choices=InstitutionType.choices,
        blank=True,
        default="",
    )
    established_year = models.PositiveIntegerField(
        null=True,
        blank=True,
        validators=[validate_established_year],
    )

    official_email = models.EmailField(blank=True)
    admissions_email = models.EmailField(blank=True, default="")
    phone_number = models.CharField(max_length=30, blank=True)
    admissions_contact_person = models.CharField(max_length=150, blank=True, default="")
    admissions_contact_number = models.CharField(max_length=30, blank=True, default="")
    website = models.URLField(blank=True)

    description = models.TextField(blank=True)

    country = models.CharField(max_length=100, blank=True)
    state = models.CharField(max_length=100, blank=True)
    city = models.CharField(max_length=100, blank=True)
    address_line_1 = models.CharField(max_length=255, blank=True)
    address_line_2 = models.CharField(max_length=255, blank=True)
    postal_code = models.CharField(max_length=20, blank=True)

    registration_number = models.CharField(
        max_length=100,
        blank=True,
    )

    accreditation_body = models.CharField(max_length=255, blank=True, default="")
    accreditation_grade = models.CharField(max_length=100, blank=True, default="")
    accreditation_reference_number = models.CharField(
        max_length=120,
        blank=True,
        default="",
    )
    accreditation_certificate = models.FileField(
        upload_to="universities/accreditation/%Y/%m/",
        blank=True,
        default="",
        validators=[validate_accreditation_certificate],
    )

    brochure = models.FileField(
        upload_to="universities/brochures/%Y/%m/",
        blank=True,
        default="",
        validators=[validate_university_brochure],
    )

    status = models.CharField(
        max_length=20,
        choices=Status.choices,
        default=Status.PENDING,
    )
    suspension_reason = models.TextField(blank=True, default="")
    status_changed_at = models.DateTimeField(null=True, blank=True)
    status_changed_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="university_status_changes",
    )

    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    def __str__(self):
        return self.name

    def calculate_profile_completion(self):
        checks = [
            bool((self.name or "").strip()),
            bool(self.logo),
            bool((self.institution_type or "").strip()),
            self.established_year is not None,
            bool((self.registration_number or "").strip()),
            bool((self.description or "").strip()),
            bool((self.website or "").strip()),
            bool((self.official_email or "").strip()),
            bool((self.admissions_email or "").strip()),
            bool((self.phone_number or "").strip()),
            bool((self.admissions_contact_person or "").strip()),
            bool((self.admissions_contact_number or "").strip()),
            bool((self.country or "").strip()),
            bool((self.state or "").strip()),
            bool((self.city or "").strip()),
            bool((self.address_line_1 or "").strip()),
            bool((self.postal_code or "").strip()),
            bool((self.accreditation_body or "").strip()),
            bool((self.accreditation_grade or "").strip()),
            bool((self.accreditation_reference_number or "").strip()),
            bool(self.accreditation_certificate),
            bool(self.brochure),
            self.campus_images.exists(),
        ]
        completed = sum(1 for item in checks if item)
        total = len(checks)
        percentage = round((completed / total) * 100) if total else 0
        return {
            "percentage": percentage,
            "completed": completed,
            "total": total,
        }


class UniversityCampusImage(models.Model):
    university = models.ForeignKey(
        University,
        on_delete=models.CASCADE,
        related_name="campus_images",
    )
    image = models.ImageField(
        upload_to="universities/campus/%Y/%m/",
        validators=[validate_university_image],
    )
    caption = models.CharField(max_length=255, blank=True, default="")
    uploaded_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["uploaded_at", "id"]

    def __str__(self):
        return f"{self.university.name} campus image #{self.pk}"
