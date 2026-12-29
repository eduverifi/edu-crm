from rest_framework.permissions import SAFE_METHODS
from rest_framework.permissions import BasePermission

from educonnect.agencies.models import get_user_agency


class IsDocumentAuthorized(BasePermission):
    """
    - STUDENT: read/download and upload/replace/delete own documents.
    - AGENT (active Agency member): read/download only for APPROVED linked students.
    - UNIVERSITY: read/download documents attached to visible applications only.
    - ADMIN: no access to document records.
    """

    def has_permission(self, request, view):
        user = request.user
        if not user or not user.is_authenticated:
            return False

        if user.role == "STUDENT":
            return True

        if user.role == "AGENT":
            return bool(get_user_agency(user)) and request.method in SAFE_METHODS

        if user.role == "UNIVERSITY":
            return request.method in SAFE_METHODS

        return False


class IsStudentOrApprovedAgency(BasePermission):
    """Allow document upload/attach/detach to STUDENT or active Agency member."""

    def has_permission(self, request, view):
        user = request.user
        if not user or not user.is_authenticated:
            return False
        if user.role == "STUDENT":
            return True
        if user.role == "AGENT":
            return bool(get_user_agency(user))
        return False


class IsAgencyVerifier(BasePermission):
    """Allow document verification/rejection only to active Agency members."""

    def has_permission(self, request, view):
        return bool(get_user_agency(request.user))
