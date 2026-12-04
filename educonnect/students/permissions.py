
from rest_framework.permissions import BasePermission, SAFE_METHODS


def is_agent_or_admin(user):
    return (
        user.is_authenticated
        and (
            user.is_superuser
            or user.role in {"AGENT", "ADMIN"}
        )
    )


class IsAgent(BasePermission):
    """Allow access to authenticated agents and administrators."""

    def has_permission(self, request, view):
        return is_agent_or_admin(request.user)


class IsStudent(BasePermission):
    """Allow access only to authenticated students."""

    def has_permission(self, request, view):
        return request.user.is_authenticated and request.user.role == "STUDENT"


class IsAgentOrReadOnlyStudent(BasePermission):
    """
    Agents can manage all student records.
    Students can only read their own student-related records.
    """

    def has_permission(self, request, view):
        user = request.user

        if is_agent_or_admin(user):
            return True

        return (
            user.is_authenticated
            and user.role == "STUDENT"
            and request.method in SAFE_METHODS
        )

    def has_object_permission(self, request, view, obj):
        user = request.user

        # Agents can access all student-related objects.
        if is_agent_or_admin(user):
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
