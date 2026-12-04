from rest_framework.permissions import BasePermission, SAFE_METHODS


class IsAgentOrReadOnlyAuthorized(BasePermission):
    """
    Agents and Admins can manage documents.
    Students and active Universities can only read documents scoped to their records.
    """

    def has_permission(self, request, view):
        user = request.user
        if not user or not user.is_authenticated:
            return False

        if user.is_superuser or user.role in {"AGENT", "ADMIN"}:
            return True

        if user.role in {"STUDENT", "UNIVERSITY"}:
            return request.method in SAFE_METHODS

        return False


class IsAgent(BasePermission):
    """Allow access only to authenticated agents and admins."""

    def has_permission(self, request, view):
        user = request.user
        return bool(
            user
            and user.is_authenticated
            and (user.is_superuser or user.role in {"AGENT", "ADMIN"})
        )
