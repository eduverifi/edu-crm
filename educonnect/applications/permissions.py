from rest_framework.permissions import SAFE_METHODS
from rest_framework.permissions import BasePermission

from educonnect.agencies.models import get_user_agency


class IsApprovedAgencyMember(BasePermission):
    """Only an active Agency member can create, edit, or delete applications."""

    def has_permission(self, request, view):
        user = request.user
        if not user or not user.is_authenticated:
            return False
        if user.role == "AGENT":
            return bool(get_user_agency(user))
        return False


# Backward-compatible alias
IsStudentOrApprovedAgency = IsApprovedAgencyMember


class IsApplicationAccessAllowed(BasePermission):
    """
    - STUDENT: read own applications
    - AGENT (active Agency member): read APPROVED linked students' applications only
    - UNIVERSITY: read submitted+ applications to own active university
    - ADMIN: no access to application records
    """

    def has_permission(self, request, view):
        user = request.user
        if not user or not user.is_authenticated:
            return False

        if user.role in {"STUDENT", "UNIVERSITY"}:
            return request.method in SAFE_METHODS

        if user.role == "AGENT":
            return bool(get_user_agency(user)) and request.method in SAFE_METHODS

        return False
