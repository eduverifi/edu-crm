from rest_framework import generics
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response

from educonnect.universities.models import University
from educonnect.universities.permissions import IsActiveUniversityUser

from .models import Department
from .serializers import DepartmentSerializer
from .serializers import DepartmentStatusSerializer


class DepartmentListCreateAPIView(generics.ListCreateAPIView):
    serializer_class = DepartmentSerializer
    permission_classes = [
        IsAuthenticated,
        IsActiveUniversityUser,
    ]

    def get_queryset(self):
        return Department.objects.filter(
            university__user=self.request.user,
            university__status=University.Status.ACTIVE,
        ).select_related("university")

    def perform_create(self, serializer):
        university = University.objects.get(
            user=self.request.user,
            status=University.Status.ACTIVE,
        )
        serializer.save(university=university)


class DepartmentDetailAPIView(generics.RetrieveUpdateAPIView):
    serializer_class = DepartmentSerializer
    permission_classes = [
        IsAuthenticated,
        IsActiveUniversityUser,
    ]

    def get_queryset(self):
        return Department.objects.filter(
            university__user=self.request.user,
            university__status=University.Status.ACTIVE,
        ).select_related("university")


class DepartmentStatusAPIView(generics.GenericAPIView):
    serializer_class = DepartmentStatusSerializer
    permission_classes = [
        IsAuthenticated,
        IsActiveUniversityUser,
    ]

    def get_queryset(self):
        return Department.objects.filter(
            university__user=self.request.user,
            university__status=University.Status.ACTIVE,
        ).select_related("university")

    def patch(self, request, *args, **kwargs):
        department = self.get_object()
        serializer = self.get_serializer(
            department,
            data=request.data,
            partial=True,
        )
        serializer.is_valid(raise_exception=True)
        serializer.save()
        return Response(
            DepartmentSerializer(
                department,
                context=self.get_serializer_context(),
            ).data,
        )
