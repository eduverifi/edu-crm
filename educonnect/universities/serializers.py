from pathlib import Path

from django.db import transaction
from rest_framework import serializers

from .models import University
from .models import UniversityCampusImage
from .validators import MAX_CAMPUS_IMAGES
from .validators import validate_accreditation_certificate
from .validators import validate_established_year
from .validators import validate_phone_format
from .validators import validate_university_brochure
from .validators import validate_university_image


class OptionalYearField(serializers.IntegerField):
    def to_internal_value(self, data):
        if data in ("", None):
            return None
        return super().to_internal_value(data)


class UniversityCampusImageSerializer(serializers.ModelSerializer):
    filename = serializers.SerializerMethodField()

    class Meta:
        model = UniversityCampusImage
        fields = [
            "id",
            "image",
            "caption",
            "filename",
            "uploaded_at",
        ]
        read_only_fields = fields

    def get_filename(self, obj):
        if not obj.image:
            return ""
        return Path(obj.image.name).name


class UniversityProfileSerializer(serializers.ModelSerializer):
    logo = serializers.ImageField(
        required=False,
        allow_null=True,
        validators=[validate_university_image],
    )
    established_year = OptionalYearField(
        required=False,
        allow_null=True,
        validators=[validate_established_year],
    )
    accreditation_certificate = serializers.FileField(
        required=False,
        allow_null=True,
        validators=[validate_accreditation_certificate],
    )
    brochure = serializers.FileField(
        required=False,
        allow_null=True,
        validators=[validate_university_brochure],
    )

    campus_images = UniversityCampusImageSerializer(many=True, read_only=True)
    campus_images_upload = serializers.ListField(
        child=serializers.ImageField(validators=[validate_university_image]),
        write_only=True,
        required=False,
    )
    remove_campus_image_ids = serializers.ListField(
        child=serializers.IntegerField(min_value=1),
        write_only=True,
        required=False,
    )
    remove_logo = serializers.BooleanField(
        write_only=True,
        required=False,
        default=False,
    )
    remove_accreditation_certificate = serializers.BooleanField(
        write_only=True,
        required=False,
        default=False,
    )
    remove_brochure = serializers.BooleanField(
        write_only=True,
        required=False,
        default=False,
    )

    profile_completion = serializers.SerializerMethodField()

    class Meta:
        model = University
        fields = [
            "id",
            "name",
            "logo",
            "institution_type",
            "established_year",
            "registration_number",
            "description",
            "website",
            "official_email",
            "admissions_email",
            "phone_number",
            "admissions_contact_person",
            "admissions_contact_number",
            "country",
            "state",
            "city",
            "address_line_1",
            "address_line_2",
            "postal_code",
            "accreditation_body",
            "accreditation_grade",
            "accreditation_reference_number",
            "accreditation_certificate",
            "brochure",
            "campus_images",
            "campus_images_upload",
            "remove_campus_image_ids",
            "remove_logo",
            "remove_accreditation_certificate",
            "remove_brochure",
            "profile_completion",
            "status",
            "created_at",
            "updated_at",
        ]
        read_only_fields = [
            "id",
            "campus_images",
            "profile_completion",
            "status",
            "created_at",
            "updated_at",
        ]

    def get_profile_completion(self, obj):
        return obj.calculate_profile_completion()

    def validate_name(self, value):
        cleaned = (value or "").strip()
        if not cleaned:
            msg = "University name is required."
            raise serializers.ValidationError(msg)
        return cleaned

    def validate_phone_number(self, value):
        validate_phone_format(value)
        return (value or "").strip()

    def validate_admissions_contact_number(self, value):
        validate_phone_format(value)
        return (value or "").strip()

    def validate(self, attrs):
        request = self.context.get("request")
        uploaded_images = list(attrs.get("campus_images_upload") or [])

        if request is not None and not uploaded_images:
            fallback_files = request.FILES.getlist("campus_images")
            for image_file in fallback_files:
                validate_university_image(image_file)
            if fallback_files:
                uploaded_images = fallback_files
                attrs["campus_images_upload"] = uploaded_images

        if self.instance is not None:
            remove_ids = set(attrs.get("remove_campus_image_ids") or [])
            removable_count = (
                self.instance.campus_images.filter(id__in=remove_ids).count()
                if remove_ids
                else 0
            )
            current_count = self.instance.campus_images.count()
            resulting_count = current_count - removable_count + len(uploaded_images)
            if resulting_count > MAX_CAMPUS_IMAGES:
                msg = f"You can store at most {MAX_CAMPUS_IMAGES} campus images."
                raise serializers.ValidationError({"campus_images_upload": msg})

        return attrs

    def _delete_storage_file(self, field_file):
        if field_file and field_file.name:
            field_file.storage.delete(field_file.name)

    def _prepare_single_file_updates(self, instance, validated_data, remove_flags):
        files_to_delete = []
        for field_name, should_remove in remove_flags.items():
            old_file = getattr(instance, field_name)
            if field_name in validated_data:
                incoming = validated_data[field_name]
                if incoming is None:
                    validated_data[field_name] = ""
                    if old_file and old_file.name:
                        files_to_delete.append(old_file)
                elif old_file and old_file.name and old_file.name != incoming.name:
                    files_to_delete.append(old_file)
            elif should_remove:
                validated_data[field_name] = ""
                if old_file and old_file.name:
                    files_to_delete.append(old_file)
        return files_to_delete

    def update(self, instance, validated_data):
        remove_flags = {
            "logo": validated_data.pop("remove_logo", False),
            "accreditation_certificate": validated_data.pop(
                "remove_accreditation_certificate",
                False,
            ),
            "brochure": validated_data.pop("remove_brochure", False),
        }
        new_campus_images = validated_data.pop("campus_images_upload", [])
        remove_campus_ids = validated_data.pop("remove_campus_image_ids", [])

        files_to_delete = self._prepare_single_file_updates(
            instance,
            validated_data,
            remove_flags,
        )

        campus_files_to_delete = []
        with transaction.atomic():
            updated_instance = super().update(instance, validated_data)

            if remove_campus_ids:
                images_to_remove = list(
                    updated_instance.campus_images.filter(id__in=remove_campus_ids),
                )
                campus_files_to_delete = [
                    item.image for item in images_to_remove if item.image
                ]
                if images_to_remove:
                    updated_instance.campus_images.filter(
                        id__in=[item.id for item in images_to_remove],
                    ).delete()

            for image_file in new_campus_images:
                UniversityCampusImage.objects.create(
                    university=updated_instance,
                    image=image_file,
                )

        for old_file in [*files_to_delete, *campus_files_to_delete]:
            self._delete_storage_file(old_file)

        prefetched = getattr(updated_instance, "_prefetched_objects_cache", None)
        if prefetched:
            prefetched.pop("campus_images", None)

        return updated_instance
