
from rest_framework.permissions import BasePermission, SAFE_METHODS


class IsAgentOrReadOnlyStudent(BasePermission):
    """
    Agents can manage documents.

    Students can only perform read operations.
    Student document ownership is checked in the API view.
    """

    def has_permission(self, request, view):
        user = request.user

        if not user or not user.is_authenticated:
            return False

        if user.role == "AGENT":
            return True

        if user.role == "STUDENT":
            return request.method in SAFE_METHODS

        return False


class IsAgent(BasePermission):
    """Allow access only to authenticated agents."""

    def has_permission(self, request, view):
        user = request.user

        return (
            user.is_authenticated
            and user.role == "AGENT"
        )
