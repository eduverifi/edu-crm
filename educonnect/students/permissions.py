
from rest_framework.permissions import BasePermission, SAFE_METHODS


class IsAgent(BasePermission):
    """Allow access only to authenticated agents."""

    def has_permission(self, request, view):
        return (
            request.user.is_authenticated
            and request.user.role == "AGENT"
        )


class IsStudent(BasePermission):
    """Allow access only to authenticated students."""

    def has_permission(self, request, view):
        return (
            request.user.is_authenticated
            and request.user.role == "STUDENT"
        )


class IsAgentOrReadOnlyStudent(BasePermission):
    """
    Agents can manage all student records.
    Students can only read their own student-related records.
    """

    def has_permission(self, request, view):
        user = request.user

        return (
            user.is_authenticated
            and user.role in ["AGENT", "STUDENT"]
        )

    def has_object_permission(self, request, view, obj):
        user = request.user

        # Agents can access all student-related objects.
        if user.role == "AGENT":
            return True

        # Students can only perform read operations.
        if user.role == "STUDENT":
            if request.method not in SAFE_METHODS:
                return False

            # Student profile object.
            if isinstance(obj, Student):
                return obj.user_id == user.id

            # Related objects: identity, English test,
            # education and work experience.
            return obj.student.user_id == user.id

        return False
