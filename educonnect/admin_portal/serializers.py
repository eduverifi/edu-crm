from django.contrib.auth.password_validation import validate_password
from django.core.exceptions import ValidationError as DjangoValidationError
from django.db import transaction
from rest_framework import serializers

from educonnect.agencies.models import Agency
from educonnect.agencies.models import AgencyMember
from educonnect.universities.models import University
from educonnect.universities.validators import validate_phone_format
from educonnect.users.models import User


class AdminUniversitySerializer(serializers.ModelSerializer):
    login_email = serializers.EmailField(source="user.email", read_only=True)
    login_name = serializers.CharField(source="user.name", read_only=True)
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
            "login_name",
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
            "suspension_reason",
            "status_changed_at",
            "created_at",
            "updated_at",
        ]
        read_only_fields = [
            "id",
            "login_name",
            "login_email",
            "suspension_reason",
            "status_changed_at",
            "created_at",
            "updated_at",
        ]

    def validate(self, attrs):
        if self.instance is None:
            for field in ("user_name", "user_email", "user_password"):
                if not str(attrs.get(field) or "").strip():
                    raise serializers.ValidationError(
                        {field: "This field is required."},
                    )
        return attrs

    def validate_name(self, value):
        cleaned = value.strip()
        if not cleaned:
            msg = "University name is required."
            raise serializers.ValidationError(msg)
        return cleaned

    def validate_phone_number(self, value):
        validate_phone_format(value)
        return (value or "").strip()

    def validate_country(self, value):
        return (value or "").strip()

    def validate_city(self, value):
        return (value or "").strip()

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

    @transaction.atomic
    def create(self, validated_data):
        email = validated_data.pop("user_email")
        password = validated_data.pop("user_password")
        user_name = validated_data.pop("user_name").strip()
        status_val = validated_data.pop("status", University.Status.ACTIVE)
        if not validated_data.get("official_email"):
            validated_data["official_email"] = email

        user = User.objects.create_user(
            email=email,
            password=password,
            name=user_name,
            role=User.Role.UNIVERSITY,
            is_active=status_val == University.Status.ACTIVE,
        )
        return University.objects.create(user=user, status=status_val, **validated_data)

    @transaction.atomic
    def update(self, instance, validated_data):
        validated_data.pop("user_email", None)
        validated_data.pop("user_password", None)
        user_name = validated_data.pop("user_name", None)
        university = super().update(instance, validated_data)
        if user_name is not None and user_name.strip():
            university.user.name = user_name.strip()
            university.user.save(update_fields=["name"])
        return university


class AdminResetPasswordSerializer(serializers.Serializer):
    new_password = serializers.CharField(write_only=True, trim_whitespace=False)

    def validate_new_password(self, value):
        try:
            validate_password(value)
        except DjangoValidationError as error:
            raise serializers.ValidationError(error.messages) from error
        return value


class AdminAgentSerializer(serializers.ModelSerializer):
    password = serializers.CharField(
        write_only=True,
        trim_whitespace=False,
        required=False,
    )
    agency_id = serializers.IntegerField(
        source="agency_membership.agency_id",
        read_only=True,
    )
    agency_name = serializers.CharField(write_only=True, required=False, max_length=255)
    agency_title = serializers.CharField(
        source="agency_membership.agency.name",
        read_only=True,
    )
    agency_invite_code = serializers.CharField(
        source="agency_membership.agency.invite_code",
        read_only=True,
        default="",
    )
    agency_status = serializers.CharField(
        source="agency_membership.agency.status",
        read_only=True,
    )
    agency_country = serializers.CharField(
        source="agency_membership.agency.country",
        read_only=True,
        default="",
    )
    agency_city = serializers.CharField(
        source="agency_membership.agency.city",
        read_only=True,
        default="",
    )
    agents_count = serializers.SerializerMethodField()
    agents = serializers.SerializerMethodField()
    country = serializers.CharField(
        write_only=True,
        required=False,
        allow_blank=True,
        default="",
    )
    city = serializers.CharField(
        write_only=True,
        required=False,
        allow_blank=True,
        default="",
    )

    class Meta:
        model = User
        fields = [
            "id",
            "name",
            "email",
            "password",
            "is_active",
            "agency_id",
            "agency_name",
            "agency_title",
            "agency_invite_code",
            "agency_status",
            "agency_country",
            "agency_city",
            "agents_count",
            "agents",
            "country",
            "city",
            "deactivation_reason",
            "deactivated_at",
            "date_joined",
        ]
        read_only_fields = [
            "id",
            "agency_id",
            "agency_title",
            "agency_invite_code",
            "agency_status",
            "agency_country",
            "agency_city",
            "agents_count",
            "agents",
            "deactivation_reason",
            "deactivated_at",
            "date_joined",
        ]

    def get_agents_count(self, obj):
        membership = getattr(obj, "agency_membership", None)
        if not membership or not membership.agency:
            return 0
        return membership.agency.members.count()

    def get_agents(self, obj):
        membership = getattr(obj, "agency_membership", None)
        if not membership or not membership.agency:
            return []
        return [
            {
                "id": member.id,
                "user_id": member.user_id,
                "name": member.user.name,
                "email": member.user.email,
                "role": member.role,
                "is_active": member.is_active,
                "deactivation_reason": member.deactivation_reason,
            }
            for member in membership.agency.members.all()
        ]

    def validate_name(self, value):
        cleaned = value.strip()
        if not cleaned:
            msg = "Agent full name is required."
            raise serializers.ValidationError(msg)
        return cleaned

    def validate_email(self, value):
        normalized = User.objects.normalize_email(value.strip())
        qs = User.objects.filter(email__iexact=normalized)
        if self.instance:
            qs = qs.exclude(pk=self.instance.pk)
        if qs.exists():
            msg = "An account with this email already exists."
            raise serializers.ValidationError(msg)
        return normalized

    def validate_password(self, value):
        try:
            validate_password(value, user=self.instance)
        except DjangoValidationError as error:
            raise serializers.ValidationError(error.messages) from error
        return value

    def validate_agency_name(self, value):
        cleaned = (value or "").strip()
        if value is not None and not cleaned:
            msg = "Agency name cannot be blank."
            raise serializers.ValidationError(msg)
        return cleaned

    def validate_country(self, value):
        return (value or "").strip()

    def validate_city(self, value):
        return (value or "").strip()

    def validate(self, attrs):
        if self.instance is None:
            if not str(attrs.get("name") or "").strip():
                raise serializers.ValidationError(
                    {"name": "Agent full name is required."},
                )
            if not str(attrs.get("email") or "").strip():
                raise serializers.ValidationError(
                    {"email": "Owner login email is required."},
                )
            if not attrs.get("password"):
                raise serializers.ValidationError({"password": "Password is required."})
        return attrs

    @transaction.atomic
    def create(self, validated_data):
        password = validated_data.pop("password", None)
        if not password:
            raise serializers.ValidationError({"password": "Password is required."})
        agency_name = (
            validated_data.pop("agency_name", "") or validated_data["name"]
        ).strip()
        country = validated_data.pop("country", "").strip()
        city = validated_data.pop("city", "").strip()
        is_active = validated_data.get("is_active", True)

        user = User.objects.create_user(
            email=validated_data["email"],
            password=password,
            name=validated_data["name"],
            role=User.Role.AGENT,
            is_active=is_active,
        )
        agency = Agency.objects.create(
            name=agency_name,
            contact_email=user.email,
            country=country,
            city=city,
            status=Agency.Status.ACTIVE if is_active else Agency.Status.SUSPENDED,
        )
        AgencyMember.objects.create(
            agency=agency,
            user=user,
            role=AgencyMember.Role.OWNER,
            is_active=is_active,
        )
        return user

    @transaction.atomic
    def update(self, instance, validated_data):
        password = validated_data.pop("password", None)
        agency_name = validated_data.pop("agency_name", None)
        country = validated_data.pop("country", None)
        city = validated_data.pop("city", None)
        user = super().update(instance, validated_data)
        if password:
            user.set_password(password)
            user.save(update_fields=["password"])
        membership = getattr(user, "agency_membership", None)
        if membership:
            agency = membership.agency
            changed = []
            if agency_name is not None and agency_name.strip():
                agency.name = agency_name.strip()
                changed.append("name")
            if country is not None:
                agency.country = country.strip()
                changed.append("country")
            if city is not None:
                agency.city = city.strip()
                changed.append("city")
            if changed:
                agency.save(update_fields=[*changed, "updated_at"])
        return user


AdminAgencySerializer = AdminAgentSerializer
