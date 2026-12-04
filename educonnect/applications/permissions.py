from rest_framework.permissions import BasePermission, SAFE_METHODS


class IsAgentOrAdmin(BasePermission):
    def has_permission(self, request, view):
        user = request.user
        return (
            user.is_authenticated
            and (
                user.is_superuser
                or user.role in {"AGENT", "ADMIN"}
            )
        )


class IsAgentAdminOrUniversity(BasePermission):
    def has_permission(self, request, view):
        user = request.user
        return (
            user.is_authenticated
            and (
                user.is_superuser
                or user.role in {"AGENT", "ADMIN", "UNIVERSITY"}
            )
        )


class IsApplicationAccessAllowed(BasePermission):
    def has_permission(self, request, view):
        user = request.user
        if not user.is_authenticated:
            return False

        if user.is_superuser or user.role in {"AGENT", "ADMIN"}:
            return True

        return user.role in {"STUDENT", "UNIVERSITY"} and request.method in SAFE_METHODS
