# Generated manually for Course.intake

from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ("courses", "0002_course_course_code_course_course_description_and_more"),
    ]

    operations = [
        migrations.AddField(
            model_name="course",
            name="intake",
            field=models.CharField(blank=True, default="", max_length=100),
        ),
    ]
