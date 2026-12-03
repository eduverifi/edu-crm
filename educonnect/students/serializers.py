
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
