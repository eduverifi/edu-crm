from django.utils import timezone
from rest_framework import viewsets
from rest_framework.exceptions import ValidationError
from rest_framework.permissions import BasePermission
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from .models import AgencyMember
from .models import get_active_membership
from .serializers import AgencyMemberSerializer
from .serializers import AgencySerializer

MIN_DEACTIVATION_REASON_LENGTH = 5


class IsActiveAgencyOwner(BasePermission):
    """Allow access only to active OWNER members of an ACTIVE Agency."""

    def has_permission(self, request, view):
        membership = get_active_membership(request.user)
        return bool(membership and membership.role == AgencyMember.Role.OWNER)


class IsActiveAgencyMember(BasePermission):
    """Allow access to active OWNER or AGENT members of an ACTIVE Agency."""

    def has_permission(self, request, view):
        return bool(get_active_membership(request.user))


class AgencyMeAPIView(APIView):
    permission_classes = [IsAuthenticated, IsActiveAgencyMember]

    def get(self, request):
        membership = get_active_membership(request.user)
        return Response(
            {
                "agency": AgencySerializer(membership.agency).data,
                "agency_role": membership.role,
                "member_id": membership.id,
            },
        )


class AgencyMemberViewSet(viewsets.ModelViewSet):
    serializer_class = AgencyMemberSerializer
    permission_classes = [IsAuthenticated, IsActiveAgencyOwner]
    http_method_names = ["get", "post", "patch", "head", "options"]

    def get_queryset(self):
        membership = get_active_membership(self.request.user)
        if not membership:
            return AgencyMember.objects.none()
        return AgencyMember.objects.select_related("user", "agency").filter(
            agency=membership.agency,
        )

    def get_serializer_context(self):
        context = super().get_serializer_context()
        membership = get_active_membership(self.request.user)
        if membership:
            context["agency"] = membership.agency
        return context

    def perform_update(self, serializer):
        instance = serializer.instance
        if (
            instance.user_id == self.request.user.id
            and not serializer.validated_data.get(
                "is_active",
                instance.is_active,
            )
        ):
            raise ValidationError(
                {"is_active": "You cannot deactivate your own owner account."},
            )
        if (
            instance.role == AgencyMember.Role.OWNER
            and not serializer.validated_data.get(
                "is_active",
                instance.is_active,
            )
        ):
            raise ValidationError(
                {"is_active": "Owner accounts must be managed by Platform Admin."},
            )

        next_active = serializer.validated_data.get("is_active", instance.is_active)
        extra_fields = {}
        if not next_active and instance.is_active:
            reason = str(self.request.data.get("reason") or "").strip()
            if len(reason) < MIN_DEACTIVATION_REASON_LENGTH:
                raise ValidationError(
                    {
                        "reason": (
                            "Please provide a reason (at least 5 characters) "
                            "to deactivate an agent."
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

        member = serializer.save(**extra_fields)
        if member.user.is_active != member.is_active:
            member.user.is_active = member.is_active
            member.user.save(update_fields=["is_active"])
