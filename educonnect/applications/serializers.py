from rest_framework import serializers

from educonnect.courses.models import Course
from educonnect.students.models import Student
from educonnect.universities.models import University

from .models import Application, ApplicationStatusHistory


class ApplicationStatusHistorySerializer(serializers.ModelSerializer):
    changed_by_email = serializers.EmailField(source="changed_by.email", read_only=True)

    class Meta:
        model = ApplicationStatusHistory
        fields = [
            "id",
            "application",
            "previous_status",
            "new_status",
            "changed_by",
            "changed_by_email",
            "remarks",
            "changed_at",
        ]
        read_only_fields = ["id", "changed_by", "changed_by_email", "changed_at"]


class ApplicationSerializer(serializers.ModelSerializer):
    student = serializers.PrimaryKeyRelatedField(queryset=Student.objects.all())
    university = serializers.PrimaryKeyRelatedField(queryset=University.objects.all())
    course = serializers.PrimaryKeyRelatedField(queryset=Course.objects.select_related("department"))

    student_name = serializers.SerializerMethodField()
    university_name = serializers.CharField(source="university.name", read_only=True)
    course_name = serializers.CharField(source="course.course_name", read_only=True)
    department_name = serializers.CharField(source="course.department.name", read_only=True)
    status_history = ApplicationStatusHistorySerializer(many=True, read_only=True)

    class Meta:
        model = Application
        fields = [
            "id",
            "student",
            "student_name",
            "university",
            "university_name",
            "course",
            "course_name",
            "department_name",
            "application_number",
            "intake",
            "application_status",
            "submission_method",
            "submission_date",
            "external_reference",
            "notes",
            "created_at",
            "updated_at",
            "status_history",
        ]
        read_only_fields = [
            "id",
            "student_name",
            "university_name",
            "course_name",
            "department_name",
            "created_at",
            "updated_at",
            "status_history",
        ]

    def get_student_name(self, obj):
        if not obj.student:
            return ""
        return f"{obj.student.first_name} {obj.student.last_name}".strip()

    def validate(self, attrs):
        student = attrs.get("student", getattr(self.instance, "student", None))
        university = attrs.get("university", getattr(self.instance, "university", None))
        course = attrs.get("course", getattr(self.instance, "course", None))
        intake = attrs.get("intake", getattr(self.instance, "intake", None))

        if university and university.status != University.Status.ACTIVE:
            raise serializers.ValidationError(
                {"university": "Selected university is not active."},
            )

        if course and university and course.department.university_id != university.id:
            raise serializers.ValidationError(
                {"course": "Selected course does not belong to the selected university."},
            )

        if course and course.status != Course.Status.ACTIVE:
            raise serializers.ValidationError(
                {"course": "Selected course is not active."},
            )

        if student and course and intake:
            duplicates = Application.objects.filter(
                student=student,
                course=course,
                intake__iexact=intake.strip(),
            )
            if self.instance:
                duplicates = duplicates.exclude(pk=self.instance.pk)
            if duplicates.exists():
                raise serializers.ValidationError(
                    "An application already exists for this student, course, and intake.",
                )

        return attrs


class ApplicationStatusUpdateSerializer(serializers.Serializer):
    new_status = serializers.ChoiceField(choices=Application.STATUS_CHOICES)
    remarks = serializers.CharField(required=False, allow_blank=True, default="")
