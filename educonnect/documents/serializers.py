import os

from rest_framework import serializers

from educonnect.applications.models import Application
from educonnect.students.models import Student

from .models import Document


class DocumentSerializer(serializers.ModelSerializer):
    student = serializers.PrimaryKeyRelatedField(
        queryset=Student.objects.all(),
        required=False,
        allow_null=True,
    )
    application = serializers.PrimaryKeyRelatedField(
        queryset=Application.objects.all(),
        required=False,
        allow_null=True,
    )
    student_name = serializers.SerializerMethodField()
    application_number = serializers.CharField(
        source="application.application_number",
        read_only=True,
    )
    download_url = serializers.SerializerMethodField()

    class Meta:
        model = Document
        fields = [
            "id",
            "student",
            "student_name",
            "application",
            "application_number",
            "document_category",
            "document_name",
            "document_file",
            "original_filename",
            "download_url",
            "uploaded_at",
            "file_size",
            "expiry_date",
            "verification_status",
            "verified_by",
            "verification_date",
            "review_comments",
            "created_at",
            "updated_at",
        ]
        read_only_fields = [
            "id",
            "student_name",
            "application_number",
            "original_filename",
            "download_url",
            "uploaded_at",
            "file_size",
            "verification_status",
            "verified_by",
            "verification_date",
            "review_comments",
            "created_at",
            "updated_at",
        ]

    def get_student_name(self, obj):
        if not obj.student:
            return ""
        return f"{obj.student.first_name} {obj.student.last_name}".strip()

    def get_download_url(self, obj):
        return f"/api/documents/{obj.pk}/download/"

    def validate(self, attrs):
        student = attrs.get("student", getattr(self.instance, "student", None))
        application = attrs.get("application", getattr(self.instance, "application", None))

        if application and student and application.student_id != student.id:
            raise serializers.ValidationError(
                {"application": "Selected application does not belong to this student."},
            )

        if application and not student:
            attrs["student"] = application.student

        return attrs

    def update(self, instance, validated_data):
        new_file = validated_data.get("document_file")
        old_file = instance.document_file
        if new_file:
            validated_data["original_filename"] = os.path.basename(new_file.name)
            # Reset verification when file is replaced
            instance.verification_status = Document.VerificationStatus.PENDING
            instance.verified_by = None
            instance.verification_date = None

        updated = super().update(instance, validated_data)

        if new_file and old_file and old_file.name != updated.document_file.name:
            old_file.storage.delete(old_file.name)

        return updated


class DocumentAttachSerializer(serializers.Serializer):
    application = serializers.PrimaryKeyRelatedField(
        queryset=Application.objects.all(),
        required=False,
        allow_null=True,
    )


class DocumentVerificationSerializer(serializers.ModelSerializer):
    class Meta:
        model = Document
        fields = [
            "verification_status",
            "review_comments",
        ]
