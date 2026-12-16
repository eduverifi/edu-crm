
from django.contrib.auth.password_validation import validate_password
from django.core.exceptions import ValidationError as DjangoValidationError
from django.db import transaction

from rest_framework import serializers

from educonnect.users.models import User
from .models import University


class AdminCreateUniversitySerializer(serializers.ModelSerializer):

    # Login account information
    user_name = serializers.CharField(
        write_only=True,
        max_length=255,
    )

    user_email = serializers.EmailField(write_only=True)

    user_password = serializers.CharField(
        write_only=True,
        trim_whitespace=False,
        style={"input_type": "password"},
    )

    class Meta:
        model = University

        fields = [
            "id",
            "name",
            "user_name",
            "user_email",
            "user_password",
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

    def validate_user_email(self, value):
        if User.objects.filter(email__iexact=value).exists():
            raise serializers.ValidationError(
                "An account with this email already exists."
            )

        return value

    def validate_user_password(self, value):
        try:
            validate_password(value)
        except DjangoValidationError as error:
            raise serializers.ValidationError(
                error.messages
            )

        return value

    @transaction.atomic
    def create(self, validated_data):

        # Extract login information
        email = validated_data.pop("user_email")
        password = validated_data.pop("user_password")
        user_name = validated_data.pop("user_name")

        # Create university login account
        user = User.objects.create_user(
            email=email,
            password=password,
            name=user_name,
            role=User.Role.UNIVERSITY,
            is_active=True,
        )

        # Create university profile as ACTIVE, matching /api/admin/universities/
        university = University.objects.create(
            user=user,
            status=University.Status.ACTIVE,
            **validated_data,
        )

        return university
