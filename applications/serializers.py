
from rest_framework import serializers

from .models import Application, ApplicationStatusHistory


class ApplicationStatusHistorySerializer(serializers.ModelSerializer):

    class Meta:
        model = ApplicationStatusHistory

        fields = [
            "id",
            "application",
            "previous_status",
            "new_status",
            "remarks",
            "changed_at",
        ]

        read_only_fields = [
            "id",
            "changed_at",
        ]


class ApplicationSerializer(serializers.ModelSerializer):

    status_history = ApplicationStatusHistorySerializer(
        many=True,
        read_only=True
    )

    class Meta:
        model = Application

        fields = [
            "id",
            "student_id",
            "university_id",
            "course_id",
            "application_number",
            "intake",
            "application_status",
            "submission_date",
            "external_reference",
            "notes",
            "created_at",
            "updated_at",
            "status_history",
        ]

        read_only_fields = [
            "id",
            "created_at",
            "updated_at",
            "status_history",
        ]


class ApplicationStatusUpdateSerializer(serializers.Serializer):

    new_status = serializers.ChoiceField(
        choices=Application.STATUS_CHOICES
    )

    remarks = serializers.CharField(
        required=False,
        allow_blank=True,
        default=""
    )
