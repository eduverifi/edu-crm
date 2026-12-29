from rest_framework.permissions import SAFE_METHODS
from rest_framework.permissions import BasePermission

from educonnect.agencies.models import get_user_agency
from educonnect.universities.models import University

from .models import Student
from .models import StudentAgencyLink

UNIVERSITY_VISIBLE_APPLICATION_STATUSES = {
    "submitted",
    "under_review",
    "more_info",
    "waitlisted",
    "accepted",
    "rejected",
}


def is_approved_linked_agency(user, student):
    agency = get_user_agency(user)
    if not (agency and student):
        return False
    return student.agency_links.filter(
        agency=agency,
        status=StudentAgencyLink.Status.APPROVED,
    ).exists()


def university_can_view_student(user, student):
    if not (user and user.is_authenticated and user.role == "UNIVERSITY" and student):
        return False
    return student.applications.filter(
        university__user=user,
        university__status=University.Status.ACTIVE,
        application_status__in=UNIVERSITY_VISIBLE_APPLICATION_STATUSES,
    ).exists()


class IsStudent(BasePermission):
    """Allow access only to authenticated students."""

    def has_permission(self, request, view):
        return bool(
            request.user
            and request.user.is_authenticated
            and request.user.role == "STUDENT",
        )


class IsAgent(BasePermission):
    """Allow access only to active members of an active Agency."""

    def has_permission(self, request, view):
        return bool(get_user_agency(request.user))


class IsStudentOrLinkedAgencyProfile(BasePermission):
    """
    - STUDENT: read and update own profile (no create/delete).
    - AGENT (active Agency member): read APPROVED linked students only (cannot edit).
    - UNIVERSITY: read profiles of students with submitted+ applications to them.
    - ADMIN: no access to individual student profiles.
    """

    def has_permission(self, request, view):
        user = request.user
        if not user or not user.is_authenticated:
            return False

        if user.role == "STUDENT":
            return request.method in (*SAFE_METHODS, "PUT", "PATCH")

        if user.role == "AGENT":
            return bool(get_user_agency(user)) and request.method in SAFE_METHODS

        if user.role == "UNIVERSITY":
            return request.method in SAFE_METHODS

        return False

    def has_object_permission(self, request, view, obj):
        user = request.user
        if user.role == "STUDENT":
            return obj.user_id == user.id and request.method in (
                *SAFE_METHODS,
                "PUT",
                "PATCH",
            )

        if user.role == "AGENT":
            return (
                is_approved_linked_agency(user, obj) and request.method in SAFE_METHODS
            )

        if user.role == "UNIVERSITY" and request.method in SAFE_METHODS:
            return university_can_view_student(user, obj)

        return False


class IsStudentOrLinkedAgencyRecord(BasePermission):
    """
    - STUDENT: manage own identity, English test, education, and work records.
    - AGENT (active Agency member): read-only access to APPROVED linked students.
    - UNIVERSITY: read records of students with submitted+ applications to them.
    - ADMIN: no access to individual student records.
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

    def has_object_permission(self, request, view, obj):
        user = request.user
        student = obj if isinstance(obj, Student) else obj.student

        if user.role == "STUDENT":
            return student.user_id == user.id

        if user.role == "AGENT":
            return (
                is_approved_linked_agency(user, student)
                and request.method in SAFE_METHODS
            )

        if user.role == "UNIVERSITY" and request.method in SAFE_METHODS:
            return university_can_view_student(user, student)

        return False
