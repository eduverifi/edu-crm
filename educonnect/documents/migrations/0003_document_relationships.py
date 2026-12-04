from django.db import migrations, models
import django.core.validators
import django.db.models.deletion
import educonnect.documents.models


class Migration(migrations.Migration):

    dependencies = [
        ("applications", "0002_application_relationships"),
        ("documents", "0002_alter_document_document_file"),
        ("students", "0002_student_user"),
    ]

    operations = [
        migrations.RemoveField(
            model_name="document",
            name="student",
        ),
        migrations.RemoveField(
            model_name="document",
            name="application",
        ),
        migrations.AddField(
            model_name="document",
            name="student",
            field=models.ForeignKey(
                blank=True,
                null=True,
                on_delete=django.db.models.deletion.CASCADE,
                related_name="documents",
                to="students.student",
            ),
        ),
        migrations.AddField(
            model_name="document",
            name="application",
            field=models.ForeignKey(
                blank=True,
                null=True,
                on_delete=django.db.models.deletion.SET_NULL,
                related_name="documents",
                to="applications.application",
            ),
        ),
        migrations.AddField(
            model_name="document",
            name="original_filename",
            field=models.CharField(blank=True, max_length=255),
        ),
        migrations.AlterField(
            model_name="document",
            name="document_file",
            field=models.FileField(
                storage=educonnect.documents.models.ProtectedDocumentStorage(),
                upload_to="student_documents/%Y/%m/",
                validators=[
                    django.core.validators.FileExtensionValidator(
                        allowed_extensions=["pdf", "jpg", "jpeg", "png"],
                    ),
                    educonnect.documents.models.validate_document_file_size,
                ],
            ),
        ),
    ]
