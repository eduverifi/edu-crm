
from rest_framework import serializers

from .models import Document


class DocumentSerializer(serializers.ModelSerializer):

    class Meta:
        model = Document

        fields = [
            "id",
            "student",
            "application",
            "document_category",
            "document_name",
            "document_file",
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
            "uploaded_at",
            "file_size",
            "verification_status",
            "verified_by",
            "verification_date",
            "review_comments",
            "created_at",
            "updated_at",
        ]


class DocumentVerificationSerializer(serializers.ModelSerializer):

    class Meta:
        model = Document

        fields = [
            "verification_status",
            "review_comments",
        ]
