from rest_framework import serializers

from .models import Department


class DepartmentSerializer(serializers.ModelSerializer):
    university = serializers.PrimaryKeyRelatedField(read_only=True)

    class Meta:
        model = Department
        fields = [
            "id",
            "university",
            "name",
            "code",
            "description",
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

    def validate_name(self, value):
        cleaned = (value or "").strip()
        if not cleaned:
            message = "Department name is required."
            raise serializers.ValidationError(message)
        departments = Department.objects.filter(
            university__user=self.context["request"].user,
            name__iexact=cleaned,
        )
        if self.instance:
            departments = departments.exclude(pk=self.instance.pk)
        if departments.exists():
            message = "A department with this name already exists."
            raise serializers.ValidationError(message)
        return cleaned

    def validate_code(self, value):
        cleaned = (value or "").strip()
        if not cleaned:
            message = "Department code is required."
            raise serializers.ValidationError(message)
        departments = Department.objects.filter(
            university__user=self.context["request"].user,
            code__iexact=cleaned,
        )
        if self.instance:
            departments = departments.exclude(pk=self.instance.pk)
        if departments.exists():
            message = "A department with this code already exists."
            raise serializers.ValidationError(message)
        return cleaned


class DepartmentStatusSerializer(serializers.ModelSerializer):
    class Meta:
        model = Department
        fields = ["status"]
