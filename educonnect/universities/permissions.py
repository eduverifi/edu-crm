from rest_framework.permissions import BasePermission

from .models import University


class IsAdminUser(BasePermission):
    """
    Allow access only to authenticated Admin users.
    """

    def has_permission(self, request, view):
        return (
            request.user
            and request.user.is_authenticated
            and (
                request.user.role == "ADMIN"
                or request.user.is_superuser
            )
        )


class IsActiveUniversityUser(BasePermission):
    """
    Allow access only to authenticated users with an active university profile.
    """

    def has_permission(self, request, view):
        return (
            request.user
            and request.user.is_authenticated
            and University.objects.filter(
                user=request.user,
                status=University.Status.ACTIVE,
            ).exists()
        )
