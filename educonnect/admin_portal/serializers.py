from django.contrib.auth.password_validation import validate_password
from django.core.exceptions import ValidationError as DjangoValidationError
from django.db import transaction
from rest_framework import serializers

from educonnect.universities.models import University
from educonnect.users.models import User


class AdminUniversitySerializer(serializers.ModelSerializer):
    login_email = serializers.EmailField(source="user.email", read_only=True)
    user_name = serializers.CharField(write_only=True, max_length=255, required=False)
    user_email = serializers.EmailField(write_only=True, required=False)
    user_password = serializers.CharField(
        write_only=True,
        trim_whitespace=False,
        required=False,
        style={"input_type": "password"},
    )

    class Meta:
        model = University
        fields = [
            "id",
            "name",
            "login_email",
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
        read_only_fields = ["id", "login_email", "created_at", "updated_at"]

    def validate(self, attrs):
        if self.instance is None:
            for field in ("user_name", "user_email", "user_password"):
                if not attrs.get(field):
                    raise serializers.ValidationError({field: "This field is required."})
        return attrs

    def validate_user_email(self, value):
        if User.objects.filter(email__iexact=value).exists():
            raise serializers.ValidationError("An account with this email already exists.")
        return value

    def validate_user_password(self, value):
        try:
            validate_password(value)
        except DjangoValidationError as error:
            raise serializers.ValidationError(error.messages)
        return value

    @transaction.atomic
    def create(self, validated_data):
        email = validated_data.pop("user_email")
        password = validated_data.pop("user_password")
        user_name = validated_data.pop("user_name")
        status_val = validated_data.pop("status", University.Status.ACTIVE)

        user = User.objects.create_user(
            email=email,
            password=password,
            name=user_name,
            role=User.Role.UNIVERSITY,
            is_active=status_val == University.Status.ACTIVE,
        )
        return University.objects.create(user=user, status=status_val, **validated_data)


class AdminResetPasswordSerializer(serializers.Serializer):
    new_password = serializers.CharField(write_only=True, trim_whitespace=False)

    def validate_new_password(self, value):
        try:
            validate_password(value)
        except DjangoValidationError as error:
            raise serializers.ValidationError(error.messages)
        return value


class AdminAgentSerializer(serializers.ModelSerializer):
    password = serializers.CharField(write_only=True, trim_whitespace=False, required=False)

    class Meta:
        model = User
        fields = ["id", "name", "email", "password", "is_active", "date_joined"]
        read_only_fields = ["id", "date_joined"]

    def validate_email(self, value):
        qs = User.objects.filter(email__iexact=value)
        if self.instance:
            qs = qs.exclude(pk=self.instance.pk)
        if qs.exists():
            raise serializers.ValidationError("An account with this email already exists.")
        return value

    def create(self, validated_data):
        password = validated_data.pop("password", None)
        if not password:
            raise serializers.ValidationError({"password": "Password is required."})
        try:
            validate_password(password)
        except DjangoValidationError as error:
            raise serializers.ValidationError({"password": error.messages})

        return User.objects.create_user(
            email=validated_data["email"],
            password=password,
            name=validated_data.get("name", ""),
            role=User.Role.AGENT,
            is_active=validated_data.get("is_active", True),
        )