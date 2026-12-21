from django.db import transaction
from django.db.models import F
from django.utils import timezone
from rest_framework import status as http_status

from educonnect.agencies.models import get_user_agency
from educonnect.courses.models import Course
from educonnect.departments.models import Department
from educonnect.documents.models import Document
from educonnect.students.models import StudentAgencyLink
from educonnect.universities.models import University

from .duplicates import find_cross_profile_duplicate
from .models import Application, ApplicationStatusHistory
from .requirements import evaluate_application_document_requirements

EDITABLE_APPLICATION_STATUSES = {"draft", "ready", "more_info"}
FINAL_APPLICATION_STATUSES = {"accepted", "rejected"}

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
    def __init__(self, detail, status_code=http_status.HTTP_400_BAD_REQUEST, field="detail"):
        super().__init__(detail)
        self.detail = detail
        self.status_code = status_code
        self.field = field

    def to_payload(self):
        if self.field == "detail":
            return {"detail": self.detail}
        return {self.field: [self.detail]}


def transition_application_status(application, new_status, user, remarks=""):
    """Enforce the single application state machine, consent gate, and history atomically."""
    cleaned_remarks = (remarks or "").strip()
    valid_statuses = {choice for choice, _ in Application.STATUS_CHOICES}
    if new_status not in valid_statuses:
        raise ApplicationTransitionError("Invalid application status.", field="new_status")

    actor_agency = get_user_agency(user) if user.role == "AGENT" else None

    with transaction.atomic():
        locked_app = Application.objects.select_for_update().get(pk=application.pk)
        previous_status = locked_app.application_status

        if previous_status == new_status:
            raise ApplicationTransitionError("Application already has this status.")

        if previous_status in FINAL_APPLICATION_STATUSES:
            if not user.is_superuser:
                raise ApplicationTransitionError(
                    f"Cannot change status after application has been {previous_status}.",
                )
            if len(cleaned_remarks) < 5:
                raise ApplicationTransitionError(
                    "Superuser break-glass reversal requires remarks (at least 5 characters).",
                    field="remarks",
                )
        elif not user.is_superuser:
            allowed_for_role = ROLE_TARGET_STATUSES.get(user.role, set())
            if new_status not in allowed_for_role:
                raise ApplicationTransitionError(
                    f"Role '{user.role}' cannot set application status to '{new_status}'.",
                    status_code=http_status.HTTP_403_FORBIDDEN,
                )

            allowed_roles = ALLOWED_TRANSITIONS.get((previous_status, new_status))
            if not allowed_roles or user.role not in allowed_roles:
                raise ApplicationTransitionError(
                    f"Invalid status transition from '{previous_status}' to '{new_status}'.",
                )

        if new_status in {"more_info", "rejected"} and len(cleaned_remarks) < 5:
            raise ApplicationTransitionError(
                "Please provide a clear justification (at least 5 characters).",
                field="remarks",
            )

        if new_status == "ready":
            if (
                not locked_app.student
                or not (locked_app.student.first_name or "").strip()
                or not locked_app.university
                or not locked_app.course
                or not (locked_app.intake or "").strip()
            ):
                raise ApplicationTransitionError(
                    "Complete student, university, course, and intake fields before marking ready.",
                )

        today = timezone.localdate()
        now = timezone.now()
        if new_status == "submitted":
            if user.role == "STUDENT" and (
                not locked_app.agency_id or not locked_app.awaiting_student_confirmation
            ):
                raise ApplicationTransitionError(
                    "Applications must be prepared and requested for submission by your linked agency.",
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
                raise ApplicationTransitionError(
                    "Selected university, course, or department is no longer active.",
                )
            if course.seat_available <= 0:
                raise ApplicationTransitionError(
                    "No seats are currently available for this course.",
                )
            if course.application_start_date > today or course.application_end_date < today:
                raise ApplicationTransitionError(
                    "Applications are currently closed for this course.",
                )

            if not (
                locked_app.student.identity_documents.exists()
                or locked_app.student.documents.filter(document_category="IDENTITY").exists()
            ):
                raise ApplicationTransitionError(
                    "At least one Identity Document must be uploaded before submitting.",
                )

            if find_cross_profile_duplicate(
                locked_app.student,
                course,
                locked_app.intake,
                exclude_app_id=locked_app.pk,
            ):
                raise ApplicationTransitionError(
                    "An application already exists for this applicant identity or email, course, and intake.",
                )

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
                raise ApplicationTransitionError(
                    "Attach at least one document before submitting.",
                )
            if not requirements["no_rejected_attached"]:
                raise ApplicationTransitionError(
                    "Remove or replace REJECTED attached documents before submitting.",
                )

            if not requirements["identity"]["attached"]:
                raise ApplicationTransitionError(
                    "Attach at least one Identity Document to this application before submitting.",
                )
            if not requirements["education"]["attached"]:
                course_label = requirements["course_qualification_level"] or "selected"
                req_label = requirements["education"]["required_label"]
                raise ApplicationTransitionError(
                    f"Attach a {req_label} Education document for this {course_label} course before submitting.",
                )

            if require_verification and not requirements["all_attached_verified"]:
                raise ApplicationTransitionError(
                    "All attached documents (including Identity and Education) must be VERIFIED by a linked agency before submitting.",
                )

            # Per-application submission consent check for Agency submissions
            if user.role == "AGENT":
                if not actor_agency:
                    raise ApplicationTransitionError(
                        "No active agency membership found for your account.",
                        status_code=http_status.HTTP_403_FORBIDDEN,
                    )
                link = locked_app.student.agency_links.filter(
                    agency=actor_agency,
                    status=StudentAgencyLink.Status.APPROVED,
                ).first()
                if not link:
                    raise ApplicationTransitionError(
                        "You are not an approved linked agency for this student.",
                        status_code=http_status.HTTP_403_FORBIDDEN,
                    )
                if not link.allow_submit_on_behalf:
                    locked_app.awaiting_student_confirmation = True
                    locked_app.submit_requested_by = user
                    locked_app.submit_requested_at = now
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
                            or f"Submission requested by {actor_agency.name}; awaiting student confirmation."
                        ),
                    )
                    return locked_app

                if not cleaned_remarks:
                    cleaned_remarks = f"Submitted on behalf of student by {actor_agency.name}."

            if user.role == "STUDENT":
                locked_app.awaiting_student_confirmation = False
                locked_app.submit_confirmed_by = user
                locked_app.submit_confirmed_at = now
                if not cleaned_remarks:
                    cleaned_remarks = "Confirmed and submitted by student."

        if new_status == "accepted":
            if not locked_app.course_id:
                raise ApplicationTransitionError("Application has no course selected.")
            updated_rows = Course.objects.filter(
                pk=locked_app.course_id,
                seat_available__gt=0,
            ).update(seat_available=F("seat_available") - 1)
            if updated_rows == 0:
                raise ApplicationTransitionError(
                    "No seats are currently available for this course.",
                )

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
            locked_app.submission_date = today
            update_fields.append("submission_date")
        locked_app.save(update_fields=update_fields)

    return locked_app
