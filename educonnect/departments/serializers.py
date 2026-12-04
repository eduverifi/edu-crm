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
        departments = Department.objects.filter(
            university__user=self.context["request"].user,
            name__iexact=value,
        )
        if self.instance:
            departments = departments.exclude(pk=self.instance.pk)
        if departments.exists():
            message = "A department with this name already exists."
            raise serializers.ValidationError(message)
        return value

    def validate_code(self, value):
        departments = Department.objects.filter(
            university__user=self.context["request"].user,
            code__iexact=value,
        )
        if self.instance:
            departments = departments.exclude(pk=self.instance.pk)
        if departments.exists():
            message = "A department with this code already exists."
            raise serializers.ValidationError(message)
        return value


class DepartmentStatusSerializer(serializers.ModelSerializer):
    class Meta:
        model = Department
        fields = ["status"]
