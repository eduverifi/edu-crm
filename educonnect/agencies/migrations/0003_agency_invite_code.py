import secrets

from django.db import migrations, models

INVITE_CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"


def _generate_unique_code(used):
    candidate = "AGY" + "".join(secrets.choice(INVITE_CODE_ALPHABET) for _ in range(5))
    while candidate in used:
        candidate = "AGY" + "".join(secrets.choice(INVITE_CODE_ALPHABET) for _ in range(5))
    used.add(candidate)
    return candidate


def apply_invite_code_schema_and_data(apps, schema_editor):
    Agency = apps.get_model("agencies", "Agency")
    table_name = Agency._meta.db_table
    connection = schema_editor.connection

    with connection.cursor() as cursor:
        existing_columns = {
            col.name
            for col in connection.introspection.get_table_description(cursor, table_name)
        }
        constraints = connection.introspection.get_constraints(cursor, table_name)

    base_field = models.CharField(blank=True, default="", max_length=20)
    base_field.set_attributes_from_name("invite_code")
    column_existed = "invite_code" in existing_columns

    if not column_existed:
        schema_editor.add_field(Agency, base_field)

    with connection.cursor() as cursor:
        cursor.execute(
            f"SELECT {schema_editor.quote_name('id')}, {schema_editor.quote_name('invite_code')} "
            f"FROM {schema_editor.quote_name(table_name)}",
        )
        rows = cursor.fetchall()

    used = {code for _, code in rows if code}
    with connection.cursor() as cursor:
        for row_id, code in rows:
            if not code:
                new_code = _generate_unique_code(used)
                cursor.execute(
                    f"UPDATE {schema_editor.quote_name(table_name)} "
                    f"SET {schema_editor.quote_name('invite_code')} = %s "
                    f"WHERE {schema_editor.quote_name('id')} = %s",
                    [new_code, row_id],
                )

    has_unique_invite_code = any(
        info.get("unique") and info.get("columns") == ["invite_code"]
        for info in constraints.values()
    )
    if not column_existed:
        unique_field = models.CharField(blank=True, max_length=20, unique=True)
        unique_field.set_attributes_from_name("invite_code")
        schema_editor.alter_field(Agency, base_field, unique_field)
    elif not has_unique_invite_code:
        schema_editor.execute(
            f"ALTER TABLE {schema_editor.quote_name(table_name)} "
            f"ADD CONSTRAINT {schema_editor.quote_name('agencies_agency_invite_code_uniq')} "
            f"UNIQUE ({schema_editor.quote_name('invite_code')})",
        )


class Migration(migrations.Migration):

    dependencies = [
        ("agencies", "0002_backfill_legacy_agencies"),
    ]

    operations = [
        migrations.SeparateDatabaseAndState(
            database_operations=[
                migrations.RunPython(
                    apply_invite_code_schema_and_data,
                    migrations.RunPython.noop,
                ),
            ],
            state_operations=[
                migrations.AddField(
                    model_name="agency",
                    name="invite_code",
                    field=models.CharField(blank=True, max_length=20, unique=True),
                ),
            ],
        ),
    ]
