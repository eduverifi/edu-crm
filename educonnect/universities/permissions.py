from rest_framework.permissions import BasePermission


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