import re
import secrets

from django.conf import settings
from django.contrib.auth import get_user_model
from django.db import models
from django.db import transaction

INVITE_CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"


def normalize_invite_code(value: str) -> str:
    return re.sub(r"\s+", "", (value or "")).upper()


def generate_agency_invite_code() -> str:
    suffix = "".join(secrets.choice(INVITE_CODE_ALPHABET) for _ in range(5))
    return f"AGY{suffix}"


class Agency(models.Model):
    """Advisory agency organization that links with students and has staff members."""

    class Status(models.TextChoices):
        ACTIVE = "ACTIVE", "Active"
        SUSPENDED = "SUSPENDED", "Suspended"

    name = models.CharField(max_length=255)
    invite_code = models.CharField(max_length=20, unique=True, blank=True)
    contact_email = models.EmailField(blank=True, default="")
    country = models.CharField(max_length=100, blank=True, default="")
    city = models.CharField(max_length=100, blank=True, default="")
    status = models.CharField(
        max_length=20,
        choices=Status.choices,
        default=Status.ACTIVE,
    )
    suspension_reason = models.TextField(blank=True, default="")
    status_changed_at = models.DateTimeField(null=True, blank=True)
    status_changed_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="agency_status_changes",
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-created_at"]
        verbose_name_plural = "Agencies"

    def __str__(self):
        return self.name

    def save(self, *args, **kwargs):
        if self.invite_code:
            self.invite_code = normalize_invite_code(self.invite_code)
        if not self.invite_code:
            candidate = generate_agency_invite_code()
            while Agency.objects.filter(invite_code=candidate).exists():
                candidate = generate_agency_invite_code()
            self.invite_code = candidate
        super().save(*args, **kwargs)


class AgencyMember(models.Model):
    """Maps an AGENT user account to an Agency with an Owner or Agent role."""

    class Role(models.TextChoices):
        OWNER = "OWNER", "Owner"
        AGENT = "AGENT", "Agent"

    agency = models.ForeignKey(
        Agency,
        on_delete=models.CASCADE,
        related_name="members",
    )
    user = models.OneToOneField(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="agency_membership",
    )
    role = models.CharField(
        max_length=10,
        choices=Role.choices,
        default=Role.AGENT,
    )
    is_active = models.BooleanField(default=True)
    deactivation_reason = models.TextField(blank=True, default="")
    deactivated_at = models.DateTimeField(null=True, blank=True)
    deactivated_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="deactivated_agency_members",
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["role", "-created_at"]

    def __str__(self):
        return f"{self.user} @ {self.agency} ({self.role})"


def ensure_legacy_agency_membership(user):
    """
    Backfill an Agency + OWNER AgencyMember for pre-existing AGENT user accounts
    created before the Agency schema existed, without bypassing suspended or
    deactivated accounts that already have an AgencyMember record.
    """
    if not (
        user and getattr(user, "pk", None) and getattr(user, "role", None) == "AGENT"
    ):
        return None
    existing = AgencyMember.objects.select_related("agency").filter(user=user).first()
    if existing:
        return existing

    with transaction.atomic():
        existing = (
            AgencyMember.objects.select_related("agency").filter(user=user).first()
        )
        if existing:
            return existing
        agency_name = (user.name or user.email or f"Agency #{user.pk}").strip()
        agency = Agency.objects.create(
            name=agency_name,
            contact_email=user.email or "",
            status=Agency.Status.ACTIVE if user.is_active else Agency.Status.SUSPENDED,
            suspension_reason=getattr(user, "deactivation_reason", "") or "",
        )
        return AgencyMember.objects.create(
            agency=agency,
            user=user,
            role=AgencyMember.Role.OWNER,
            is_active=user.is_active,
            deactivation_reason=getattr(user, "deactivation_reason", "") or "",
            deactivated_at=getattr(user, "deactivated_at", None),
            deactivated_by=getattr(user, "deactivated_by", None),
        )


def sync_legacy_agency_users():
    """Backfill Agency + OWNER records for any legacy AGENT users missing membership."""
    user_model = get_user_model()

    legacy_users = user_model.objects.filter(
        role="AGENT",
        agency_membership__isnull=True,
    )
    for legacy_user in legacy_users:
        ensure_legacy_agency_membership(legacy_user)


def get_active_membership(user):
    """Return active AgencyMember for an authenticated AGENT in an ACTIVE Agency."""
    if not (user and user.is_authenticated and user.role == "AGENT"):
        return None
    membership = ensure_legacy_agency_membership(user)
    if (
        not membership
        or not membership.is_active
        or membership.agency.status != Agency.Status.ACTIVE
    ):
        return None
    return membership


def get_user_agency(user):
    """Return the active Agency for an authenticated AGENT user, or None."""
    membership = get_active_membership(user)
    return membership.agency if membership else None
