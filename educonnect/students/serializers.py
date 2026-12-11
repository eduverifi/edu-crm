from django.db import transaction
from rest_framework import serializers
from .models import (
    Student,
    StudentIdentity,
    EnglishTest,
    EducationRecord,
    WorkExperience,
)


class StudentSerializer(serializers.ModelSerializer):
    class Meta:
        model = Student
        fields = "__all__"
        read_only_fields = ("id", "created_at", "updated_at")


class StudentIdentitySerializer(serializers.ModelSerializer):
    class Meta:
        model = StudentIdentity
        fields = "__all__"
        read_only_fields = ("id", "created_at", "updated_at")
        validators = []

    def create(self, validated_data):
        student = validated_data["student"]
        is_primary = validated_data.get(
            "is_primary_identity_document", False
        )

        with transaction.atomic():
            if is_primary:
                # Lock this student's row while changing primary status.
                Student.objects.select_for_update().get(pk=student.pk)

                # Remove primary status from any previous identity document.
                StudentIdentity.objects.filter(
                    student=student,
                    is_primary_identity_document=True,
                ).update(is_primary_identity_document=False)

            return super().create(validated_data)

    def update(self, instance, validated_data):
        student = validated_data.get("student", instance.student)

        is_primary = validated_data.get(
            "is_primary_identity_document",
            instance.is_primary_identity_document,
        )

        with transaction.atomic():
            if is_primary:
                Student.objects.select_for_update().get(pk=student.pk)

                StudentIdentity.objects.filter(
                    student=student,
                    is_primary_identity_document=True,
                ).exclude(
                    pk=instance.pk
                ).update(is_primary_identity_document=False)

            return super().update(instance, validated_data)

class EnglishTestSerializer(serializers.ModelSerializer):
    class Meta:
        model = EnglishTest
        fields = "__all__"
        read_only_fields = ("id", "created_at", "updated_at")


class EducationRecordSerializer(serializers.ModelSerializer):
    class Meta:
        model = EducationRecord
        fields = "__all__"
        read_only_fields = ("id", "created_at", "updated_at")


class WorkExperienceSerializer(serializers.ModelSerializer):
    class Meta:
        model = WorkExperience
        fields = "__all__"
        read_only_fields = ("id", "created_at", "updated_at")
