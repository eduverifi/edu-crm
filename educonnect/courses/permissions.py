from rest_framework.permissions import BasePermission

from educonnect.universities.models import University


class IsActiveUniversityUser(BasePermission):
    """
    Allow access only to authenticated, active University users.
    """

    def has_permission(self, request, view):

        if not request.user or not request.user.is_authenticated:
            return False

        return University.objects.filter(
            user=request.user,
            status=University.Status.ACTIVE,
        ).exists()
