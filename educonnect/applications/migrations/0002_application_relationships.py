from django.conf import settings
from django.db import migrations, models
import django.db.models.deletion


class Migration(migrations.Migration):

    dependencies = [
        ("applications", "0001_initial"),
        ("courses", "0001_initial"),
        ("students", "0002_student_user"),
        ("universities", "0001_initial"),
        migrations.swappable_dependency(settings.AUTH_USER_MODEL),
    ]

    operations = [
        migrations.AlterModelOptions(
            name="application",
            options={"ordering": ["-created_at"]},
        ),
        migrations.RemoveField(
            model_name="application",
            name="student_id",
        ),
        migrations.RemoveField(
            model_name="application",
            name="university_id",
        ),
        migrations.RemoveField(
            model_name="application",
            name="course_id",
        ),
        migrations.AddField(
            model_name="application",
            name="student",
            field=models.ForeignKey(
                blank=True,
                null=True,
                on_delete=django.db.models.deletion.CASCADE,
                related_name="applications",
                to="students.student",
            ),
        ),
        migrations.AddField(
            model_name="application",
            name="university",
            field=models.ForeignKey(
                blank=True,
                null=True,
                on_delete=django.db.models.deletion.PROTECT,
                related_name="applications",
                to="universities.university",
            ),
        ),
        migrations.AddField(
            model_name="application",
            name="course",
            field=models.ForeignKey(
                blank=True,
                null=True,
                on_delete=django.db.models.deletion.PROTECT,
                related_name="applications",
                to="courses.course",
            ),
        ),
        migrations.AddField(
            model_name="application",
            name="submission_method",
            field=models.CharField(
                blank=True,
                choices=[
                    ("PORTAL", "University Portal"),
                    ("EMAIL", "Email"),
                    ("AGENT_PORTAL", "Agent Portal"),
                    ("DIRECT", "Direct"),
                    ("OTHER", "Other"),
                ],
                max_length=30,
            ),
        ),
        migrations.AlterField(
            model_name="application",
            name="application_number",
            field=models.CharField(blank=True, max_length=30, unique=True),
        ),
        migrations.AddField(
            model_name="applicationstatushistory",
            name="changed_by",
            field=models.ForeignKey(
                blank=True,
                null=True,
                on_delete=django.db.models.deletion.SET_NULL,
                related_name="application_status_changes",
                to=settings.AUTH_USER_MODEL,
            ),
        ),
        migrations.AddConstraint(
            model_name="application",
            constraint=models.UniqueConstraint(
                fields=("student", "course", "intake"),
                name="unique_student_course_intake",
            ),
        ),
    ]
