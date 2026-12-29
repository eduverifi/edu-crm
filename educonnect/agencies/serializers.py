from django.contrib.auth.password_validation import validate_password
from django.core.exceptions import ValidationError as DjangoValidationError
from django.db import transaction
from rest_framework import serializers

from educonnect.users.models import User

from .models import Agency
from .models import AgencyMember


class AgencySerializer(serializers.ModelSerializer):
    class Meta:
        model = Agency
        fields = [
            "id",
            "name",
            "invite_code",
            "contact_email",
            "country",
            "city",
            "status",
            "suspension_reason",
            "status_changed_at",
            "created_at",
            "updated_at",
        ]
        read_only_fields = fields


class AgencyMemberSerializer(serializers.ModelSerializer):
    name = serializers.CharField(source="user.name", read_only=True)
    email = serializers.EmailField(source="user.email", read_only=True)
    user_name = serializers.CharField(write_only=True, max_length=255, required=False)
    user_email = serializers.EmailField(write_only=True, required=False)
    user_password = serializers.CharField(
        write_only=True,
        trim_whitespace=False,
        required=False,
        style={"input_type": "password"},
    )

    class Meta:
        model = AgencyMember
        fields = [
            "id",
            "agency",
            "user",
            "name",
            "email",
            "user_name",
            "user_email",
            "user_password",
            "role",
            "is_active",
            "deactivation_reason",
            "deactivated_at",
            "created_at",
        ]
        read_only_fields = [
            "id",
            "agency",
            "user",
            "name",
            "email",
            "role",
            "deactivation_reason",
            "deactivated_at",
            "created_at",
        ]

    def validate_user_name(self, value):
        cleaned = (value or "").strip()
        if not cleaned:
            msg = "Full name is required."
            raise serializers.ValidationError(msg)
        return cleaned

    def validate_user_email(self, value):
        normalized = User.objects.normalize_email(value.strip())
        if User.objects.filter(email__iexact=normalized).exists():
            msg = "An account with this email already exists."
            raise serializers.ValidationError(msg)
        return normalized

    def validate_user_password(self, value):
        try:
            validate_password(value)
        except DjangoValidationError as error:
            raise serializers.ValidationError(error.messages) from error
        return value

    def validate(self, attrs):
        if self.instance is None:
            for field in ("user_name", "user_email", "user_password"):
                if not str(attrs.get(field) or "").strip():
                    raise serializers.ValidationError(
                        {field: "This field is required."},
                    )
        return attrs

    @transaction.atomic
    def create(self, validated_data):
        agency = self.context["agency"]
        email = validated_data.pop("user_email")
        password = validated_data.pop("user_password")
        name = validated_data.pop("user_name").strip()
        is_active = validated_data.get("is_active", True)

        user = User.objects.create_user(
            email=email,
            password=password,
            name=name,
            role=User.Role.AGENT,
            is_active=is_active,
        )
        return AgencyMember.objects.create(
            agency=agency,
            user=user,
            role=AgencyMember.Role.AGENT,
            is_active=is_active,
        )
