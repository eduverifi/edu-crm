from django.db.models import Q

from educonnect.students.models import Student
from educonnect.students.models import StudentIdentity
from educonnect.students.models import normalize_identity_number

from .models import Application


def find_cross_profile_duplicate(student, course, intake, exclude_app_id=None):
    """
    Layer 2 duplicate check: block creating or submitting a second application for the
    same (course, intake) by another Student profile sharing the same normalized primary
    identity (document_type, issuing_country, document_number) or email address.
    """
    if not (student and course and (intake or "").strip()):
        return None

    other_student_ids = set()

    email_candidates = {
        value.strip()
        for value in (
            student.email_address,
            getattr(student.user, "email", "") if student.user_id else "",
        )
        if value and value.strip()
    }
    for email in email_candidates:
        other_student_ids.update(
            Student.objects.exclude(pk=student.pk)
            .filter(Q(email_address__iexact=email) | Q(user__email__iexact=email))
            .values_list("id", flat=True),
        )

    for identity_doc in student.identity_documents.all():
        if identity_doc.document_number:
            norm_num = normalize_identity_number(identity_doc.document_number)
            other_student_ids.update(
                StudentIdentity.objects.exclude(student_id=student.pk)
                .filter(
                    document_type__iexact=identity_doc.document_type,
                    issuing_country__iexact=identity_doc.issuing_country,
                    document_number__iexact=norm_num,
                )
                .values_list("student_id", flat=True),
            )

    if not other_student_ids:
        return None

    qs = Application.objects.filter(
        student_id__in=other_student_ids,
        course=course,
        intake__iexact=intake.strip(),
    )
    if exclude_app_id:
        qs = qs.exclude(pk=exclude_app_id)
    return qs.first()


def _student_emails(student):
    return {
        value.strip().lower()
        for value in (
            student.email_address,
            getattr(student.user, "email", "") if student.user_id else "",
        )
        if value and value.strip()
    }


def _student_name_dob_key(student):
    if not (student.first_name and student.last_name and student.date_of_birth):
        return None
    return (
        student.first_name.strip().lower(),
        student.last_name.strip().lower(),
        str(student.date_of_birth),
    )


def _index_duplicate_groups(apps):
    email_groups = {}
    id_number_groups = {}
    name_dob_groups = {}

    for app in apps:
        student = app.student
        for email in _student_emails(student):
            email_groups.setdefault(email, set()).add(student.id)

        for identity in student.identity_documents.all():
            norm = normalize_identity_number(identity.document_number)
            if norm:
                id_number_groups.setdefault(norm, set()).add(student.id)

        key = _student_name_dob_key(student)
        if key:
            name_dob_groups.setdefault(key, set()).add(student.id)

    return email_groups, id_number_groups, name_dob_groups


def compute_university_duplicate_signals(university_id):
    """
    Layer 3 university queue check: flag applications at the same university whose
    student shares an email, identity number, or (name + date_of_birth) with another
    student profile applying to the same university.
    """
    if not university_id:
        return {}

    visible_statuses = {
        "submitted",
        "under_review",
        "more_info",
        "waitlisted",
        "accepted",
        "rejected",
    }
    apps = list(
        Application.objects.filter(
            university_id=university_id,
            application_status__in=visible_statuses,
            student__isnull=False,
        )
        .select_related("student", "student__user")
        .prefetch_related("student__identity_documents"),
    )

    email_groups, id_number_groups, name_dob_groups = _index_duplicate_groups(apps)

    signals_by_app = {}
    for app in apps:
        student = app.student
        signals = []

        if any(
            len(email_groups.get(email, set())) > 1
            for email in _student_emails(student)
        ):
            signals.append("Matching email across student profiles")

        has_matching_id = any(
            norm and len(id_number_groups.get(norm, set())) > 1
            for norm in (
                normalize_identity_number(identity.document_number)
                for identity in student.identity_documents.all()
            )
        )
        if has_matching_id:
            signals.append("Matching identity number across student profiles")

        key = _student_name_dob_key(student)
        if key and len(name_dob_groups.get(key, set())) > 1:
            signals.append(
                "Matching name and date of birth across student profiles",
            )

        if signals:
            signals_by_app[app.id] = signals

    return signals_by_app
