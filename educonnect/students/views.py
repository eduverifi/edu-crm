
from rest_framework import viewsets
from rest_framework.decorators import action
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework import status
from .permissions import IsAgentOrReadOnlyStudent, IsAgentOrStudentSelfProfile, IsStudent


from .permissions import is_agent_or_admin
from .models import (
    Student,
    StudentIdentity,
    EnglishTest,
    EducationRecord,
    WorkExperience,
)

from .serializers import (
    StudentSerializer,
    StudentIdentitySerializer,
    EnglishTestSerializer,
    EducationRecordSerializer,
    WorkExperienceSerializer,
)


class StudentViewSet(viewsets.ModelViewSet):
    serializer_class = StudentSerializer
    permission_classes = [IsAuthenticated, IsAgentOrStudentSelfProfile]

    def get_queryset(self):
        user = self.request.user

        if is_agent_or_admin(user):
            return Student.objects.all()

        if user.role == "STUDENT":
            return Student.objects.filter(user=user)

        return Student.objects.none()

    @action(
    detail=False,
    methods=["get"],
    url_path="my-profile",
    permission_classes=[IsAuthenticated, IsStudent],
)
    def my_profile(self, request):
        student = self.get_queryset().first()

        if not student:
            return Response(
                {"detail": "Student profile not found."},
                status=status.HTTP_404_NOT_FOUND,
            )

        serializer = self.get_serializer(student)
        return Response(serializer.data)


class StudentIdentityViewSet(viewsets.ModelViewSet):
    serializer_class = StudentIdentitySerializer
    permission_classes = [IsAuthenticated, IsAgentOrReadOnlyStudent]

    def get_queryset(self):
        user = self.request.user

        queryset = StudentIdentity.objects.select_related("student")

        if is_agent_or_admin(user):
            return queryset.all()

        if user.role == "STUDENT":
            return queryset.filter(student__user=user)

        return queryset.none()


class EnglishTestViewSet(viewsets.ModelViewSet):
    serializer_class = EnglishTestSerializer
    permission_classes = [IsAuthenticated, IsAgentOrReadOnlyStudent]

    def get_queryset(self):
        user = self.request.user

        queryset = EnglishTest.objects.select_related("student")

        if is_agent_or_admin(user):
            return queryset.all()

        if user.role == "STUDENT":
            return queryset.filter(student__user=user)

        return queryset.none()


class EducationRecordViewSet(viewsets.ModelViewSet):
    serializer_class = EducationRecordSerializer
    permission_classes = [IsAuthenticated, IsAgentOrReadOnlyStudent]

    def get_queryset(self):
        user = self.request.user

        queryset = EducationRecord.objects.select_related("student")

        if is_agent_or_admin(user):
            return queryset.all()

        if user.role == "STUDENT":
            return queryset.filter(student__user=user)

        return queryset.none()


class WorkExperienceViewSet(viewsets.ModelViewSet):
    serializer_class = WorkExperienceSerializer
    permission_classes = [IsAuthenticated, IsAgentOrReadOnlyStudent]

    def get_queryset(self):
        user = self.request.user

        queryset = WorkExperience.objects.select_related("student")

        if is_agent_or_admin(user):
            return queryset.all()

        if user.role == "STUDENT":
            return queryset.filter(student__user=user)

        return queryset.none()
