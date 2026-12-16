from django.db import migrations


def backfill_legacy_agencies(apps, schema_editor):
    User = apps.get_model("users", "User")
    Agency = apps.get_model("agencies", "Agency")
    AgencyMember = apps.get_model("agencies", "AgencyMember")

    existing_user_ids = set(AgencyMember.objects.values_list("user_id", flat=True))
    for user in User.objects.filter(role="AGENT"):
        if user.pk in existing_user_ids:
            continue
        agency_name = (user.name or user.email or f"Agency #{user.pk}").strip()
        agency = Agency.objects.create(
            name=agency_name,
            contact_email=user.email or "",
            status="ACTIVE" if user.is_active else "SUSPENDED",
            suspension_reason=getattr(user, "deactivation_reason", "") or "",
        )
        AgencyMember.objects.create(
            agency=agency,
            user=user,
            role="OWNER",
            is_active=user.is_active,
            deactivation_reason=getattr(user, "deactivation_reason", "") or "",
            deactivated_at=getattr(user, "deactivated_at", None),
            deactivated_by_id=getattr(user, "deactivated_by_id", None),
        )


class Migration(migrations.Migration):

    dependencies = [
        ("agencies", "0001_initial"),
        ("users", "0003_user_deactivated_at_user_deactivated_by_and_more"),
    ]

    operations = [
        migrations.RunPython(backfill_legacy_agencies, migrations.RunPython.noop),
    ]
