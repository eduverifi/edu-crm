from rest_framework import serializers

from .models import University


class UniversityProfileSerializer(serializers.ModelSerializer):
    class Meta:
        model = University
        fields = [
            "id",
            "name",
            "official_email",
            "phone_number",
            "website",
            "description",
            "country",
            "state",
            "city",
            "address_line_1",
            "address_line_2",
            "postal_code",
            "registration_number",
            "status",
            "created_at",
            "updated_at",
        ]
        read_only_fields = [
            "id",
            "status",
            "created_at",
            "updated_at",
        ]
