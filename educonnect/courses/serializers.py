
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

    seat_available = serializers.IntegerField(
        min_value=0,
    )

    class Meta:
        model = Course

        fields = [
            "course_id",
            "department_id",
            "department_name",
            "course_name",
            "course_details",
            "seat_available",
            "application_start_date",
            "application_end_date",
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
            self.fields["department_id"].queryset = (
                Department.objects.filter(
                    university__user=request.user,
                    university__status=University.Status.ACTIVE,
                )
            )

    def validate(self, attrs):

        start_date = attrs.get("application_start_date")
        end_date = attrs.get("application_end_date")

        if self.instance:
            if start_date is None:
                start_date = self.instance.application_start_date

            if end_date is None:
                end_date = self.instance.application_end_date

        if (
            start_date is not None
            and end_date is not None
            and end_date < start_date
        ):
            raise serializers.ValidationError({
                "application_end_date":
                    "Application end date cannot be earlier than start date."
            })

        return attrs
