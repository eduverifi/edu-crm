from rest_framework import status, viewsets
from rest_framework.decorators import action
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from educonnect.applications.models import Application
from educonnect.students.models import Student
from educonnect.universities.models import University
from educonnect.users.models import User

from .permissions import IsAdminUser
from .serializers import (
    AdminAgentSerializer,
    AdminResetPasswordSerializer,
    AdminUniversitySerializer,
)


class AdminDashboardSummaryView(APIView):
    permission_classes = [IsAuthenticated, IsAdminUser]

    def get(self, request):
        return Response(
            {
                "total_universities": University.objects.count(),
                "active_universities": University.objects.filter(
                    status=University.Status.ACTIVE,
                ).count(),
                "pending_universities": University.objects.filter(
                    status=University.Status.PENDING,
                ).count(),
                "suspended_universities": University.objects.filter(
                    status=University.Status.SUSPENDED,
                ).count(),
                "total_agents": User.objects.filter(role=User.Role.AGENT).count(),
                "total_students": Student.objects.count(),
                "total_applications": Application.objects.count(),
            },
        )


class AdminUniversityViewSet(viewsets.ModelViewSet):
    queryset = University.objects.select_related("user").order_by("-created_at")
    serializer_class = AdminUniversitySerializer
    permission_classes = [IsAuthenticated, IsAdminUser]

    @action(detail=True, methods=["post"], url_path="set-status")
    def set_status(self, request, pk=None):
        university = self.get_object()
        new_status = request.data.get("status")
        if new_status not in University.Status.values:
            return Response(
                {"detail": f"Invalid status. Choose from {University.Status.values}."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        university.status = new_status
        university.save(update_fields=["status", "updated_at"])
        university.user.is_active = new_status == University.Status.ACTIVE
        university.user.save(update_fields=["is_active"])
        return Response(self.get_serializer(university).data)

    @action(detail=True, methods=["post"], url_path="reset-password")
    def reset_password(self, request, pk=None):
        university = self.get_object()
        serializer = AdminResetPasswordSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        university.user.set_password(serializer.validated_data["new_password"])
        university.user.save(update_fields=["password"])
        return Response({"detail": "University password reset successfully."})


class AdminAgentViewSet(viewsets.ModelViewSet):
    serializer_class = AdminAgentSerializer
    permission_classes = [IsAuthenticated, IsAdminUser]

    def get_queryset(self):
        return User.objects.filter(role=User.Role.AGENT).order_by("-date_joined")