from django.db.models import Count
from django.db.models import Q
from django.utils import timezone
from rest_framework import status
from rest_framework import viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import ValidationError
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from educonnect.agencies.models import Agency
from educonnect.agencies.models import AgencyMember
from educonnect.agencies.models import sync_legacy_agency_users
from educonnect.applications.models import Application
from educonnect.students.models import Student
from educonnect.universities.models import University
from educonnect.users.models import User

from .permissions import IsAdminUser
from .serializers import AdminAgentSerializer
from .serializers import AdminResetPasswordSerializer
from .serializers import AdminUniversitySerializer

MIN_JUSTIFICATION_LENGTH = 5


class AdminDashboardSummaryView(APIView):
    permission_classes = [IsAuthenticated, IsAdminUser]

    def get(self, request):
        sync_legacy_agency_users()
        university_stats = University.objects.aggregate(
            total_universities=Count("id"),
            active_universities=Count("id", filter=Q(status=University.Status.ACTIVE)),
            pending_universities=Count(
                "id",
                filter=Q(status=University.Status.PENDING),
            ),
            suspended_universities=Count(
                "id",
                filter=Q(status=University.Status.SUSPENDED),
            ),
        )
        agency_stats = Agency.objects.aggregate(
            total_agencies=Count("id"),
            active_agencies=Count("id", filter=Q(status=Agency.Status.ACTIVE)),
            suspended_agencies=Count("id", filter=Q(status=Agency.Status.SUSPENDED)),
        )
        return Response(
            {
                **university_stats,
                **agency_stats,
                "total_agents": Agency.objects.count(),
                "total_students": Student.objects.count(),
                "total_applications": Application.objects.count(),
            },
        )


class AdminUniversityViewSet(viewsets.ModelViewSet):
    queryset = University.objects.select_related("user").order_by("-created_at")
    serializer_class = AdminUniversitySerializer
    permission_classes = [IsAuthenticated, IsAdminUser]
    http_method_names = ["get", "post", "put", "patch", "head", "options"]

    def perform_update(self, serializer):
        instance = serializer.instance
        next_status = serializer.validated_data.get("status", instance.status)
        reason = str(self.request.data.get("reason") or "").strip()
        if (
            next_status == University.Status.SUSPENDED
            and instance.status != University.Status.SUSPENDED
        ):
            if len(reason) < MIN_JUSTIFICATION_LENGTH:
                raise ValidationError(
                    {
                        "reason": (
                            "Please provide a justification (at least 5 characters) "
                            "to suspend a university."
                        ),
                    },
                )

        extra_fields = {}
        if next_status != instance.status:
            extra_fields["status_changed_at"] = timezone.now()
            extra_fields["status_changed_by"] = self.request.user
            extra_fields["suspension_reason"] = (
                reason if next_status == University.Status.SUSPENDED else ""
            )

        university = serializer.save(**extra_fields)
        should_be_active = university.status == University.Status.ACTIVE
        if university.user.is_active != should_be_active:
            university.user.is_active = should_be_active
            university.user.save(update_fields=["is_active"])

    @action(detail=True, methods=["post"], url_path="set-status")
    def set_status(self, request, pk=None):
        university = self.get_object()
        new_status = str(request.data.get("status") or "").strip().upper()
        reason = str(request.data.get("reason") or "").strip()

        if new_status not in University.Status.values:
            return Response(
                {"detail": f"Invalid status. Choose from {University.Status.values}."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        if (
            new_status == University.Status.SUSPENDED
            and len(reason) < MIN_JUSTIFICATION_LENGTH
        ):
            return Response(
                {
                    "reason": [
                        (
                            "Please provide a justification (at least 5 characters) "
                            "to suspend a university."
                        ),
                    ],
                },
                status=status.HTTP_400_BAD_REQUEST,
            )

        university.status = new_status
        university.suspension_reason = (
            reason if new_status == University.Status.SUSPENDED else ""
        )
        university.status_changed_at = timezone.now()
        university.status_changed_by = request.user
        university.save(
            update_fields=[
                "status",
                "suspension_reason",
                "status_changed_at",
                "status_changed_by",
                "updated_at",
            ],
        )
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
    http_method_names = ["get", "post", "put", "patch", "head", "options"]

    def get_queryset(self):
        sync_legacy_agency_users()
        return (
            User.objects.select_related("agency_membership__agency")
            .prefetch_related("agency_membership__agency__members__user")
            .filter(role=User.Role.AGENT)
            .exclude(agency_membership__role=AgencyMember.Role.AGENT)
            .order_by("-date_joined")
        )

    def perform_update(self, serializer):
        instance = serializer.instance
        next_active = serializer.validated_data.get("is_active", instance.is_active)
        if instance.pk == self.request.user.pk and not next_active:
            raise ValidationError(
                {"is_active": "You cannot deactivate your own account."},
            )
        extra_fields = {}
        reason = str(self.request.data.get("reason") or "").strip()
        if not next_active and instance.is_active:
            if len(reason) < MIN_JUSTIFICATION_LENGTH:
                raise ValidationError(
                    {
                        "reason": (
                            "Please provide a justification (at least 5 characters) "
                            "to suspend an agency."
                        ),
                    },
                )
            extra_fields["deactivation_reason"] = reason
            extra_fields["deactivated_at"] = timezone.now()
            extra_fields["deactivated_by"] = self.request.user
        elif next_active and not instance.is_active:
            extra_fields["deactivation_reason"] = ""
            extra_fields["deactivated_at"] = None
            extra_fields["deactivated_by"] = None
        user = serializer.save(**extra_fields)

        membership = getattr(user, "agency_membership", None)
        if membership:
            agency = membership.agency
            target_status = (
                Agency.Status.ACTIVE if user.is_active else Agency.Status.SUSPENDED
            )
            if agency.status != target_status:
                agency.status = target_status
                agency.suspension_reason = (
                    reason if target_status == Agency.Status.SUSPENDED else ""
                )
                agency.status_changed_at = timezone.now()
                agency.status_changed_by = self.request.user
                agency.save(
                    update_fields=[
                        "status",
                        "suspension_reason",
                        "status_changed_at",
                        "status_changed_by",
                        "updated_at",
                    ],
                )
            if membership.is_active != user.is_active:
                membership.is_active = user.is_active
                membership.save(update_fields=["is_active", "updated_at"])
