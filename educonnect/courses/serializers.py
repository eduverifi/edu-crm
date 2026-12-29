from rest_framework import serializers

from educonnect.departments.models import Department
from educonnect.universities.models import University

from .models import Course


class CourseSerializer(serializers.ModelSerializer):
    department_id = serializers.PrimaryKeyRelatedField(
        source="department",
        queryset=Department.objects.none(),
    )

    department_name = serializers.CharField(
        source="department.name",
        read_only=True,
    )

    course_code = serializers.CharField(
        max_length=30,
        required=False,
        allow_blank=True,
        allow_null=True,
        default="",
    )

    degree_type = serializers.CharField(
        max_length=120,
        required=False,
        allow_blank=True,
        allow_null=True,
        default="",
    )

    course_duration = serializers.IntegerField(
        required=False,
        allow_null=True,
        min_value=1,
    )

    medium_of_instruction = serializers.CharField(
        max_length=100,
        required=False,
        allow_blank=True,
        allow_null=True,
        default="",
    )

    course_description = serializers.CharField(
        required=False,
        allow_blank=True,
        allow_null=True,
        default="",
    )

    intake = serializers.CharField(
        max_length=100,
        required=False,
        allow_blank=True,
        allow_null=True,
        default="",
    )

    seat_available = serializers.IntegerField(
        min_value=0,
    )

    class Meta:
        model = Course

        fields = [
            "course_id",
            "department_id",
            "department_name",
            "course_code",
            "course_name",
            "qualification_level",
            "degree_type",
            "course_duration",
            "duration_unit",
            "study_mode",
            "delivery_mode",
            "medium_of_instruction",
            "course_description",
            "course_details",
            "seat_available",
            "application_start_date",
            "application_end_date",
            "intake",
            "status",
        ]

        read_only_fields = [
            "course_id",
            "status",
        ]

    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)

        request = self.context.get("request")

        if request and request.user.is_authenticated:
            self.fields["department_id"].queryset = Department.objects.filter(
                university__user=request.user,
                university__status=University.Status.ACTIVE,
            )

    def _clean_text(self, value):
        return (value or "").strip()

    def validate_course_code(self, value):
        return self._clean_text(value)

    def validate_course_name(self, value):
        cleaned = self._clean_text(value)
        if not cleaned:
            msg = "Course name is required."
            raise serializers.ValidationError(msg)
        return cleaned

    def validate_degree_type(self, value):
        return self._clean_text(value)

    def validate_medium_of_instruction(self, value):
        return self._clean_text(value)

    def validate_course_description(self, value):
        return self._clean_text(value)

    def validate_intake(self, value):
        return self._clean_text(value)

    def validate(self, attrs):
        department = attrs.get(
            "department",
            self.instance.department if self.instance else None,
        )
        if (
            department is not None
            and department.status != Department.Status.ACTIVE
            and (not self.instance or self.instance.department_id != department.id)
        ):
            raise serializers.ValidationError(
                {
                    "department_id": (
                        "Courses can only be assigned to an active department."
                    ),
                },
            )

        course_code = attrs.get(
            "course_code",
            self.instance.course_code if self.instance else "",
        )
        course_code = self._clean_text(course_code)

        if department and course_code:
            duplicate_qs = Course.objects.filter(
                department=department,
                course_code__iexact=course_code,
            )
            if self.instance:
                duplicate_qs = duplicate_qs.exclude(pk=self.instance.pk)
            if duplicate_qs.exists():
                raise serializers.ValidationError(
                    {
                        "course_code": (
                            "A course with this code already exists in this department."
                        ),
                    },
                )

        course_duration = attrs.get(
            "course_duration",
            self.instance.course_duration if self.instance else None,
        )
        duration_unit = attrs.get(
            "duration_unit",
            self.instance.duration_unit if self.instance else "",
        )
        duration_unit = self._clean_text(duration_unit)

        if course_duration is not None and not duration_unit:
            raise serializers.ValidationError(
                {
                    "duration_unit": (
                        "Duration unit is required when course duration is specified."
                    ),
                },
            )
        if duration_unit and course_duration is None:
            raise serializers.ValidationError(
                {
                    "course_duration": (
                        "Course duration is required when duration unit is selected."
                    ),
                },
            )

        start_date = attrs.get(
            "application_start_date",
            self.instance.application_start_date if self.instance else None,
        )
        end_date = attrs.get(
            "application_end_date",
            self.instance.application_end_date if self.instance else None,
        )

        if start_date is not None and end_date is not None and end_date < start_date:
            raise serializers.ValidationError(
                {
                    "application_end_date": (
                        "Application end date cannot be earlier than start date."
                    ),
                },
            )

        intake = self._clean_text(
            attrs.get("intake", self.instance.intake if self.instance else ""),
        )
        if not intake and start_date is not None:
            attrs["intake"] = start_date.strftime("%B %Y")
        elif "intake" in attrs:
            attrs["intake"] = intake

        return attrs
