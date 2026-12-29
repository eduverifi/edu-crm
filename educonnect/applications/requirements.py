from educonnect.courses.models import Course
from educonnect.documents.models import Document
from educonnect.students.models import EducationRecord
from educonnect.students.models import StudentAgencyLink

EDUCATION_CATEGORIES = {
    Document.DocumentCategory.EDUCATION,
    Document.DocumentCategory.SECONDARY_EDUCATION,
    Document.DocumentCategory.TERTIARY_EDUCATION,
}

COURSE_EDUCATION_RULES = {
    Course.QualificationLevel.CERTIFICATE: {
        "accepted_levels": [
            EducationRecord.EducationLevel.SSLC,
            EducationRecord.EducationLevel.HIGHER_SECONDARY,
            EducationRecord.EducationLevel.SECONDARY,
            EducationRecord.EducationLevel.CERTIFICATE,
            EducationRecord.EducationLevel.DIPLOMA,
            EducationRecord.EducationLevel.UNDERGRADUATE,
            EducationRecord.EducationLevel.POSTGRADUATE,
            EducationRecord.EducationLevel.DOCTORAL,
            EducationRecord.EducationLevel.TERTIARY,
            EducationRecord.EducationLevel.OTHER,
        ],
        "recommended_level": EducationRecord.EducationLevel.SECONDARY,
        "required_label": "Secondary / High School or higher",
    },
    Course.QualificationLevel.DIPLOMA: {
        "accepted_levels": [
            EducationRecord.EducationLevel.SSLC,
            EducationRecord.EducationLevel.HIGHER_SECONDARY,
            EducationRecord.EducationLevel.SECONDARY,
            EducationRecord.EducationLevel.CERTIFICATE,
            EducationRecord.EducationLevel.DIPLOMA,
            EducationRecord.EducationLevel.UNDERGRADUATE,
            EducationRecord.EducationLevel.POSTGRADUATE,
            EducationRecord.EducationLevel.DOCTORAL,
            EducationRecord.EducationLevel.TERTIARY,
            EducationRecord.EducationLevel.OTHER,
        ],
        "recommended_level": EducationRecord.EducationLevel.SECONDARY,
        "required_label": "Secondary / High School or higher",
    },
    Course.QualificationLevel.UNDERGRADUATE: {
        "accepted_levels": [
            EducationRecord.EducationLevel.SSLC,
            EducationRecord.EducationLevel.HIGHER_SECONDARY,
            EducationRecord.EducationLevel.SECONDARY,
            EducationRecord.EducationLevel.CERTIFICATE,
            EducationRecord.EducationLevel.DIPLOMA,
            EducationRecord.EducationLevel.UNDERGRADUATE,
            EducationRecord.EducationLevel.POSTGRADUATE,
            EducationRecord.EducationLevel.DOCTORAL,
            EducationRecord.EducationLevel.TERTIARY,
        ],
        "recommended_level": EducationRecord.EducationLevel.SECONDARY,
        "required_label": "Secondary / High School or higher",
    },
    Course.QualificationLevel.POSTGRADUATE: {
        "accepted_levels": [
            EducationRecord.EducationLevel.UNDERGRADUATE,
            EducationRecord.EducationLevel.POSTGRADUATE,
            EducationRecord.EducationLevel.DOCTORAL,
            EducationRecord.EducationLevel.TERTIARY,
        ],
        "recommended_level": EducationRecord.EducationLevel.UNDERGRADUATE,
        "required_label": "Undergraduate degree or higher",
    },
    Course.QualificationLevel.DOCTORAL: {
        "accepted_levels": [
            EducationRecord.EducationLevel.POSTGRADUATE,
            EducationRecord.EducationLevel.DOCTORAL,
            EducationRecord.EducationLevel.TERTIARY,
        ],
        "recommended_level": EducationRecord.EducationLevel.POSTGRADUATE,
        "required_label": "Postgraduate degree or higher",
    },
}

DEFAULT_EDUCATION_RULE = {
    "accepted_levels": [
        EducationRecord.EducationLevel.SSLC,
        EducationRecord.EducationLevel.HIGHER_SECONDARY,
        EducationRecord.EducationLevel.SECONDARY,
        EducationRecord.EducationLevel.CERTIFICATE,
        EducationRecord.EducationLevel.DIPLOMA,
        EducationRecord.EducationLevel.UNDERGRADUATE,
        EducationRecord.EducationLevel.POSTGRADUATE,
        EducationRecord.EducationLevel.DOCTORAL,
        EducationRecord.EducationLevel.TERTIARY,
        EducationRecord.EducationLevel.OTHER,
    ],
    "recommended_level": EducationRecord.EducationLevel.UNDERGRADUATE,
    "required_label": "Education qualification document",
}


def build_course_requirements_checklist(qualification_level):
    """Return required/optional document slots for a course's qualification level."""
    level = (qualification_level or "").strip()
    rule = resolve_course_education_rule(level)
    items = [
        {
            "key": "identity_proof",
            "title": "Identity Proof",
            "subtitle": "Primary identity document (Passport / National ID / Aadhaar)",
            "category": "IDENTITY",
            "accepted_levels": [],
            "recommended_level": "",
            "required": True,
        },
        {
            "key": "tenth_certificate",
            "title": "10th / Secondary Certificate",
            "subtitle": "Secondary school marksheet or certificate",
            "category": "EDUCATION",
            "accepted_levels": [EducationRecord.EducationLevel.SECONDARY],
            "recommended_level": EducationRecord.EducationLevel.SECONDARY,
            "required": level
            in {
                Course.QualificationLevel.CERTIFICATE,
                Course.QualificationLevel.DIPLOMA,
                Course.QualificationLevel.UNDERGRADUATE,
            },
        },
        {
            "key": "twelfth_certificate",
            "title": "12th / Higher Secondary Certificate",
            "subtitle": "Higher secondary or equivalent certificate",
            "category": "EDUCATION",
            "accepted_levels": [
                EducationRecord.EducationLevel.SECONDARY,
                EducationRecord.EducationLevel.CERTIFICATE,
            ],
            "recommended_level": EducationRecord.EducationLevel.SECONDARY,
            "required": level
            in {
                Course.QualificationLevel.DIPLOMA,
                Course.QualificationLevel.UNDERGRADUATE,
            },
        },
    ]

    if level == Course.QualificationLevel.POSTGRADUATE:
        items.append(
            {
                "key": "undergraduate_degree",
                "title": "Undergraduate Degree & Transcripts",
                "subtitle": "Bachelor's degree certificate and academic transcripts",
                "category": "EDUCATION",
                "accepted_levels": list(rule["accepted_levels"]),
                "recommended_level": EducationRecord.EducationLevel.UNDERGRADUATE,
                "required": True,
            },
        )
    elif level == Course.QualificationLevel.DOCTORAL:
        items.append(
            {
                "key": "undergraduate_degree",
                "title": "Undergraduate Degree & Transcripts",
                "subtitle": "Bachelor's degree certificate and transcripts",
                "category": "EDUCATION",
                "accepted_levels": [
                    EducationRecord.EducationLevel.UNDERGRADUATE,
                    EducationRecord.EducationLevel.TERTIARY,
                ],
                "recommended_level": EducationRecord.EducationLevel.UNDERGRADUATE,
                "required": False,
            },
        )
        items.append(
            {
                "key": "postgraduate_degree",
                "title": "Postgraduate Degree & Transcripts",
                "subtitle": "Master's degree certificate and transcripts",
                "category": "EDUCATION",
                "accepted_levels": list(rule["accepted_levels"]),
                "recommended_level": EducationRecord.EducationLevel.POSTGRADUATE,
                "required": True,
            },
        )
    elif not level or level == Course.QualificationLevel.OTHER:
        items.append(
            {
                "key": "education_certificate",
                "title": "Education Qualification Certificate",
                "subtitle": "Highest completed academic certificate / transcript",
                "category": "EDUCATION",
                "accepted_levels": list(rule["accepted_levels"]),
                "recommended_level": rule["recommended_level"],
                "required": True,
            },
        )

    items.append(
        {
            "key": "transfer_certificate",
            "title": "Transfer / Supporting Document",
            "subtitle": (
                "Course-specific supporting document "
                "(Transfer Certificate / Resume / CV)"
            ),
            "category": "SUPPORTING",
            "accepted_levels": [],
            "recommended_level": "",
            "required": False,
        },
    )
    return items


def resolve_course_education_rule(qualification_level):
    level = (qualification_level or "").strip()
    return COURSE_EDUCATION_RULES.get(level, DEFAULT_EDUCATION_RULE)


def resolve_document_education_level(document):
    if document.education_record_id and document.education_record:
        return document.education_record.education_level or ""
    if document.document_category == Document.DocumentCategory.SECONDARY_EDUCATION:
        return EducationRecord.EducationLevel.SECONDARY
    if document.document_category == Document.DocumentCategory.TERTIARY_EDUCATION:
        return EducationRecord.EducationLevel.TERTIARY
    return ""


def get_effective_application_attachments(application):
    """
    Collect all documents linked to an application via either the ApplicationDocument
    join table or legacy Document.application FK without double-counting.
    Returns list of dicts with doc, attachment, and verification_status.
    """
    by_doc_id = {}
    for att in application.application_documents.select_related(
        "document",
        "document__education_record",
        "education_record",
    ).all():
        by_doc_id[att.document_id] = {
            "doc": att.document,
            "attachment": att,
            "verification_status": att.verification_status
            or att.document.verification_status,
        }
    for doc in application.documents.select_related("education_record").all():
        if doc.id not in by_doc_id:
            by_doc_id[doc.id] = {
                "doc": doc,
                "attachment": None,
                "verification_status": doc.verification_status,
            }
    return list(by_doc_id.values())


def evaluate_application_document_requirements(application, require_verification=None):
    """
    Evaluate attached documents against:
    1) At least one attached (and verified when agency-linked) Identity Document.
    2) At least one attached (and verified when agency-linked) Education Document
       whose level satisfies the selected Course's qualification_level.
    """
    if require_verification is None:
        require_verification = bool(
            application.agency_id
            or (
                application.student_id
                and application.student.agency_links.filter(
                    status=StudentAgencyLink.Status.APPROVED,
                ).exists()
            ),
        )

    course_level = (
        getattr(application.course, "qualification_level", "") or ""
        if application.course_id
        else ""
    )
    rule = resolve_course_education_rule(course_level)
    accepted_set = set(rule["accepted_levels"])

    attached_entries = get_effective_application_attachments(application)
    no_rejected = not any(
        entry["verification_status"] == Document.VerificationStatus.REJECTED
        for entry in attached_entries
    )
    all_verified = bool(attached_entries) and all(
        entry["verification_status"] == Document.VerificationStatus.VERIFIED
        for entry in attached_entries
    )

    identity_entries = [
        entry
        for entry in attached_entries
        if entry["doc"].document_category == Document.DocumentCategory.IDENTITY
    ]
    verified_identity_entries = [
        entry
        for entry in identity_entries
        if entry["verification_status"] == Document.VerificationStatus.VERIFIED
    ]

    education_entries = [
        entry
        for entry in attached_entries
        if entry["doc"].document_category in EDUCATION_CATEGORIES
    ]
    matching_education_entries = []
    attached_education_levels = []
    for entry in education_entries:
        doc = entry["doc"]
        doc_level = resolve_document_education_level(doc)
        if doc_level:
            attached_education_levels.append(doc_level)
        if doc_level in accepted_set or (not doc_level and not course_level):
            matching_education_entries.append(entry)

    verified_matching_education_entries = [
        entry
        for entry in matching_education_entries
        if entry["verification_status"] == Document.VerificationStatus.VERIFIED
    ]

    selected_edu_records = list(
        application.selected_educations.select_related("education_record").all(),
    )
    matching_selected_edu_records = [
        sel
        for sel in selected_edu_records
        if sel.education_record
        and (sel.education_record.education_level in accepted_set or not course_level)
    ]
    for sel in selected_edu_records:
        if sel.education_record and sel.education_record.education_level:
            if sel.education_record.education_level not in attached_education_levels:
                attached_education_levels.append(sel.education_record.education_level)

    identity_ok = bool(
        verified_identity_entries if require_verification else identity_entries,
    )
    education_attached = bool(
        matching_education_entries or matching_selected_edu_records,
    )
    education_ok = bool(
        (verified_matching_education_entries or matching_selected_edu_records)
        if require_verification
        else education_attached,
    )
    verification_ok = all_verified if require_verification else no_rejected

    return {
        "course_qualification_level": course_level,
        "require_verification": require_verification,
        "checklist": build_course_requirements_checklist(course_level),
        "identity": {
            "attached": bool(identity_entries),
            "verified": bool(verified_identity_entries),
            "satisfied": identity_ok,
            "attached_document_ids": [entry["doc"].id for entry in identity_entries],
        },
        "education": {
            "required_label": rule["required_label"],
            "accepted_levels": list(rule["accepted_levels"]),
            "recommended_level": rule["recommended_level"],
            "attached": education_attached,
            "verified": bool(
                verified_matching_education_entries or matching_selected_edu_records,
            ),
            "satisfied": education_ok,
            "attached_levels": attached_education_levels,
            "matching_document_ids": [
                entry["doc"].id for entry in matching_education_entries
            ],
            "selected_education_ids": [
                sel.education_record_id for sel in matching_selected_edu_records
            ],
        },
        "has_any_attached": bool(attached_entries),
        "no_rejected_attached": no_rejected,
        "all_attached_verified": all_verified,
        "ready_to_submit": bool(
            attached_entries
            and no_rejected
            and verification_ok
            and identity_ok
            and education_ok,
        ),
    }
