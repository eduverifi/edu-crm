from django.db import transaction
from django.db.models import F
from django.utils import timezone
from rest_framework import status as http_status

from educonnect.agencies.models import get_user_agency
from educonnect.courses.models import Course
from educonnect.departments.models import Department
from educonnect.students.models import StudentAgencyLink
from educonnect.universities.models import University

from .duplicates import find_cross_profile_duplicate
from .models import Application
from .models import ApplicationStatusHistory
from .requirements import evaluate_application_document_requirements

EDITABLE_APPLICATION_STATUSES = {"draft", "ready", "more_info"}
FINAL_APPLICATION_STATUSES = {"accepted", "rejected"}
MIN_REMARKS_LENGTH = 5

ALLOWED_TRANSITIONS = {
    ("draft", "ready"): {"AGENT"},
    ("draft", "submitted"): {"STUDENT", "AGENT"},
    ("ready", "submitted"): {"STUDENT", "AGENT"},
    ("more_info", "submitted"): {"STUDENT", "AGENT"},
    ("submitted", "under_review"): {"UNIVERSITY"},
    ("under_review", "more_info"): {"UNIVERSITY"},
    ("under_review", "waitlisted"): {"UNIVERSITY"},
    ("under_review", "accepted"): {"UNIVERSITY"},
    ("under_review", "rejected"): {"UNIVERSITY"},
    ("waitlisted", "more_info"): {"UNIVERSITY"},
    ("waitlisted", "accepted"): {"UNIVERSITY"},
    ("waitlisted", "rejected"): {"UNIVERSITY"},
}

ROLE_TARGET_STATUSES = {
    "STUDENT": {"submitted"},
    "AGENT": {"ready", "submitted"},
    "UNIVERSITY": {"under_review", "more_info", "waitlisted", "accepted", "rejected"},
    "ADMIN": set(),
}


class ApplicationTransitionError(Exception):
    def __init__(
        self,
        detail,
        status_code=http_status.HTTP_400_BAD_REQUEST,
        field="detail",
    ):
        super().__init__(detail)
        self.detail = detail
        self.status_code = status_code
        self.field = field

    def to_payload(self):
        if self.field == "detail":
            return {"detail": self.detail}
        return {self.field: [self.detail]}


def _fail(detail, status_code=http_status.HTTP_400_BAD_REQUEST, field="detail"):
    raise ApplicationTransitionError(detail, status_code=status_code, field=field)


def _validate_transition_permission(previous_status, new_status, user, cleaned_remarks):
    if previous_status == new_status:
        _fail("Application already has this status.")

    if previous_status in FINAL_APPLICATION_STATUSES:
        if not user.is_superuser:
            _fail(
                f"Cannot change status after application has been {previous_status}.",
            )
        if len(cleaned_remarks) < MIN_REMARKS_LENGTH:
            _fail(
                (
                    "Superuser break-glass reversal requires remarks "
                    "(at least 5 characters)."
                ),
                field="remarks",
            )
    elif not user.is_superuser:
        allowed_for_role = ROLE_TARGET_STATUSES.get(user.role, set())
        if new_status not in allowed_for_role:
            _fail(
                f"Role '{user.role}' cannot set application status to '{new_status}'.",
                status_code=http_status.HTTP_403_FORBIDDEN,
            )

        allowed_roles = ALLOWED_TRANSITIONS.get((previous_status, new_status))
        if not allowed_roles or user.role not in allowed_roles:
            _fail(
                f"Invalid status transition from '{previous_status}' "
                f"to '{new_status}'.",
            )

    if (
        new_status in {"more_info", "rejected"}
        and len(cleaned_remarks) < MIN_REMARKS_LENGTH
    ):
        _fail(
            "Please provide a clear justification (at least 5 characters).",
            field="remarks",
        )


def _validate_ready_fields(locked_app):
    if (
        not locked_app.student
        or not (locked_app.student.first_name or "").strip()
        or not locked_app.university
        or not locked_app.course
        or not (locked_app.intake or "").strip()
    ):
        _fail(
            "Complete student, university, course, and intake fields "
            "before marking ready.",
        )


def _validate_document_requirements(locked_app, user):
    has_linked_agency = bool(
        locked_app.student
        and locked_app.student.agency_links.filter(
            status=StudentAgencyLink.Status.APPROVED,
        ).exists(),
    )
    require_verification = has_linked_agency or user.role == "AGENT"
    requirements = evaluate_application_document_requirements(
        locked_app,
        require_verification=require_verification,
    )

    if not requirements["has_any_attached"]:
        _fail("Attach at least one document before submitting.")
    if not requirements["no_rejected_attached"]:
        _fail("Remove or replace REJECTED attached documents before submitting.")
    if not requirements["identity"]["attached"]:
        _fail(
            "Attach at least one Identity Document to this application "
            "before submitting.",
        )
    if not requirements["education"]["attached"]:
        course_label = requirements["course_qualification_level"] or "selected"
        req_label = requirements["education"]["required_label"]
        _fail(
            f"Attach a {req_label} Education document for this "
            f"{course_label} course before submitting.",
        )
    if require_verification and not requirements["all_attached_verified"]:
        _fail(
            "All attached documents (including Identity and Education) must be "
            "VERIFIED by a linked agency before submitting.",
        )


def _validate_submission_prerequisites(locked_app, user, today):
    if user.role == "STUDENT" and (
        not locked_app.agency_id or not locked_app.awaiting_student_confirmation
    ):
        _fail(
            (
                "Applications must be prepared and requested for submission "
                "by your linked agency."
            ),
            status_code=http_status.HTTP_403_FORBIDDEN,
        )

    university = locked_app.university
    course = locked_app.course
    if (
        not university
        or university.status != University.Status.ACTIVE
        or not course
        or course.status != Course.Status.ACTIVE
        or course.department.status != Department.Status.ACTIVE
    ):
        _fail("Selected university, course, or department is no longer active.")
    if course.seat_available <= 0:
        _fail("No seats are currently available for this course.")
    if course.application_start_date > today or course.application_end_date < today:
        _fail("Applications are currently closed for this course.")

    if not (
        locked_app.student.identity_documents.exists()
        or locked_app.student.documents.filter(document_category="IDENTITY").exists()
    ):
        _fail("At least one Identity Document must be uploaded before submitting.")

    if find_cross_profile_duplicate(
        locked_app.student,
        course,
        locked_app.intake,
        exclude_app_id=locked_app.pk,
    ):
        _fail(
            "An application already exists for this applicant identity or email, "
            "course, and intake.",
        )

    _validate_document_requirements(locked_app, user)


def _request_student_confirmation_if_needed(
    locked_app,
    previous_status,
    user,
    actor_agency,
    cleaned_remarks,
):
    if not actor_agency:
        _fail(
            "No active agency membership found for your account.",
            status_code=http_status.HTTP_403_FORBIDDEN,
        )
    link = locked_app.student.agency_links.filter(
        agency=actor_agency,
        status=StudentAgencyLink.Status.APPROVED,
    ).first()
    if not link:
        _fail(
            "You are not an approved linked agency for this student.",
            status_code=http_status.HTTP_403_FORBIDDEN,
        )
    if link.allow_submit_on_behalf:
        return False

    locked_app.awaiting_student_confirmation = True
    locked_app.submit_requested_by = user
    locked_app.submit_requested_at = timezone.now()
    locked_app.save(
        update_fields=[
            "awaiting_student_confirmation",
            "submit_requested_by",
            "submit_requested_at",
            "updated_at",
        ],
    )
    ApplicationStatusHistory.objects.create(
        application=locked_app,
        previous_status=previous_status,
        new_status=previous_status,
        changed_by=user,
        changed_by_agency=actor_agency,
        remarks=(
            cleaned_remarks
            or (
                f"Submission requested by {actor_agency.name}; "
                "awaiting student confirmation."
            )
        ),
    )
    return True


def _prepare_submission(
    locked_app,
    previous_status,
    user,
    actor_agency,
    cleaned_remarks,
):
    today = timezone.localdate()
    _validate_submission_prerequisites(locked_app, user, today)

    if user.role == "AGENT":
        if _request_student_confirmation_if_needed(
            locked_app,
            previous_status,
            user,
            actor_agency,
            cleaned_remarks,
        ):
            return True, cleaned_remarks
        if not cleaned_remarks:
            cleaned_remarks = f"Submitted on behalf of student by {actor_agency.name}."

    if user.role == "STUDENT":
        locked_app.awaiting_student_confirmation = False
        locked_app.submit_confirmed_by = user
        locked_app.submit_confirmed_at = timezone.now()
        if not cleaned_remarks:
            cleaned_remarks = "Confirmed and submitted by student."

    return False, cleaned_remarks


def transition_application_status(application, new_status, user, remarks=""):
    """Enforce the application state machine, consent gate, and history atomically."""
    cleaned_remarks = (remarks or "").strip()
    valid_statuses = {choice for choice, _ in Application.STATUS_CHOICES}
    if new_status not in valid_statuses:
        _fail("Invalid application status.", field="new_status")

    actor_agency = get_user_agency(user) if user.role == "AGENT" else None

    with transaction.atomic():
        locked_app = Application.objects.select_for_update().get(pk=application.pk)
        previous_status = locked_app.application_status

        _validate_transition_permission(
            previous_status,
            new_status,
            user,
            cleaned_remarks,
        )

        if new_status == "ready":
            _validate_ready_fields(locked_app)

        if new_status == "submitted":
            awaiting_confirmation, cleaned_remarks = _prepare_submission(
                locked_app,
                previous_status,
                user,
                actor_agency,
                cleaned_remarks,
            )
            if awaiting_confirmation:
                return locked_app

        if new_status == "accepted":
            if not locked_app.course_id:
                _fail("Application has no course selected.")
            updated_rows = Course.objects.filter(
                pk=locked_app.course_id,
                seat_available__gt=0,
            ).update(seat_available=F("seat_available") - 1)
            if updated_rows == 0:
                _fail("No seats are currently available for this course.")

        ApplicationStatusHistory.objects.create(
            application=locked_app,
            previous_status=previous_status,
            new_status=new_status,
            changed_by=user,
            changed_by_agency=actor_agency,
            remarks=cleaned_remarks,
        )

        locked_app.application_status = new_status
        update_fields = [
            "application_status",
            "awaiting_student_confirmation",
            "submit_confirmed_by",
            "submit_confirmed_at",
            "updated_at",
        ]
        if new_status == "submitted" and not locked_app.submission_date:
            locked_app.submission_date = timezone.localdate()
            update_fields.append("submission_date")
        locked_app.save(update_fields=update_fields)

    return locked_app
