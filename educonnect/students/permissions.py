from rest_framework.permissions import BasePermission, SAFE_METHODS

from .models import Student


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


class IsAgentOrStudentSelfProfile(BasePermission):
    """
    Agents/Admins can manage all student profiles.
    Students can read and update their own profile only.
    """

    def has_permission(self, request, view):
        user = request.user
        if is_agent_or_admin(user):
            return True

        return (
            user.is_authenticated
            and user.role == "STUDENT"
            and request.method in (*SAFE_METHODS, "PUT", "PATCH")
        )

    def has_object_permission(self, request, view, obj):
        user = request.user
        if is_agent_or_admin(user):
            return True

        if user.role == "STUDENT":
            return obj.user_id == user.id

        return False


class IsAgentOrReadOnlyStudent(BasePermission):
    """
    Agents can manage all student records.
    Students can only read their own related records.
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
        if is_agent_or_admin(user):
            return True

        if user.role == "STUDENT":
            if request.method not in SAFE_METHODS:
                return False
            if isinstance(obj, Student):
                return obj.user_id == user.id
            return obj.student.user_id == user.id

        return False