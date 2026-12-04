
from django.db import transaction
from django.shortcuts import get_object_or_404

from rest_framework import generics, status
from rest_framework.response import Response
from rest_framework.views import APIView

from educonnect.students.models import Student

from .models import Application, ApplicationStatusHistory
from .permissions import IsAgentOrAdmin
from .permissions import IsApplicationReadOnlyOrAgentAdmin

from .serializers import (
    ApplicationSerializer,
    ApplicationStatusHistorySerializer,
    ApplicationStatusUpdateSerializer,
)


class ApplicationListCreateAPIView(generics.ListCreateAPIView):
    queryset = Application.objects.all()
    serializer_class = ApplicationSerializer

    def get_permissions(self):
        if self.request.method == "POST":
            return [IsAgentOrAdmin()]
        return [IsApplicationReadOnlyOrAgentAdmin()]

    def get_queryset(self):
        user = self.request.user
        if user.is_superuser or user.role in {"AGENT", "ADMIN"}:
            return Application.objects.all()

        if user.role == "STUDENT":
            student_ids = Student.objects.filter(user=user).values_list(
                "id",
                flat=True,
            )
            return Application.objects.filter(student_id__in=student_ids)

        return Application.objects.none()


class ApplicationStatusUpdateAPIView(APIView):
    permission_classes = [IsAgentOrAdmin]

    def patch(self, request, pk):
        application = get_object_or_404(Application, pk=pk)

        serializer = ApplicationStatusUpdateSerializer(
            data=request.data
        )
        serializer.is_valid(raise_exception=True)

        new_status = serializer.validated_data["new_status"]
        remarks = serializer.validated_data["remarks"]

        previous_status = application.application_status

        if previous_status == new_status:
            return Response(
                {"detail": "Application already has this status."},
                status=status.HTTP_400_BAD_REQUEST
            )

        with transaction.atomic():

            ApplicationStatusHistory.objects.create(
                application=application,
                previous_status=previous_status,
                new_status=new_status,
                remarks=remarks,
            )

            application.application_status = new_status
            application.save(
                update_fields=["application_status", "updated_at"]
            )

        response_serializer = ApplicationSerializer(application)

        return Response(
            response_serializer.data,
            status=status.HTTP_200_OK
        )


class ApplicationStatusHistoryListAPIView(generics.ListAPIView):
    serializer_class = ApplicationStatusHistorySerializer
    permission_classes = [IsApplicationReadOnlyOrAgentAdmin]

    def get_queryset(self):
        application = get_object_or_404(
            self._get_accessible_applications(),
            pk=self.kwargs["pk"],
        )

        return ApplicationStatusHistory.objects.filter(
            application=application
        ).order_by("-changed_at")

    def _get_accessible_applications(self):
        user = self.request.user
        if user.is_superuser or user.role in {"AGENT", "ADMIN"}:
            return Application.objects.all()

        if user.role == "STUDENT":
            student_ids = Student.objects.filter(user=user).values_list(
                "id",
                flat=True,
            )
            return Application.objects.filter(student_id__in=student_ids)

        return Application.objects.none()
