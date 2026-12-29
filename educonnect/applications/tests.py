import json
import tempfile
from datetime import date
from http import HTTPStatus
from unittest.mock import MagicMock
from unittest.mock import patch

import pytest
from django.core.files.uploadedfile import SimpleUploadedFile
from django.db import IntegrityError
from django.db import transaction
from django.test import TestCase
from django.test import override_settings
from rest_framework.test import APIClient

from educonnect.agencies.models import Agency
from educonnect.agencies.models import AgencyMember
from educonnect.courses.models import Course
from educonnect.departments.models import Department
from educonnect.documents.models import Document
from educonnect.students.models import EducationRecord
from educonnect.students.models import Student
from educonnect.students.models import StudentAgencyLink
from educonnect.students.models import StudentIdentity
from educonnect.universities.models import University
from educonnect.users.models import User

from .models import Application
from .models import ApplicationStatusHistory

TEST_PASSWORD = "test-password"  # noqa: S105
INITIAL_SEAT_AVAILABLE = 25
EXPECTED_REMAINING_SEATS = 24
EXPECTED_ATTACHED_COUNT = 2
MIN_IDENTITY_DOC_TYPE_COUNT = 5
EXPECTED_SUPPORTING_DOC_TYPE_COUNT = 4


class ApplicationAPITests(TestCase):
    def setUp(self):
        self.media_directory = tempfile.TemporaryDirectory()
        self.addCleanup(self.media_directory.cleanup)
        self.media_settings = override_settings(
            MEDIA_ROOT=self.media_directory.name,
            PROTECTED_MEDIA_ROOT=self.media_directory.name,
        )
        self.media_settings.enable()
        self.addCleanup(self.media_settings.disable)

        self.admin = User.objects.create_user(
            email="admin@example.com",
            password=TEST_PASSWORD,
            role=User.Role.ADMIN,
            name="Admin User",
        )
        self.superuser = User.objects.create_superuser(
            email="super@example.com",
            password=TEST_PASSWORD,
        )
        self.agent = User.objects.create_user(
            email="agent@example.com",
            password=TEST_PASSWORD,
            role=User.Role.AGENT,
            name="Linked Counselor",
        )
        self.linked_agency = Agency.objects.create(
            name="Linked Agency",
            status=Agency.Status.ACTIVE,
        )
        AgencyMember.objects.create(
            agency=self.linked_agency,
            user=self.agent,
            role=AgencyMember.Role.OWNER,
            is_active=True,
        )
        self.unlinked_agent = User.objects.create_user(
            email="unlinked-agent@example.com",
            password=TEST_PASSWORD,
            role=User.Role.AGENT,
            name="Unlinked Counselor",
        )
        self.unlinked_agency = Agency.objects.create(
            name="Unlinked Agency",
            status=Agency.Status.ACTIVE,
        )
        AgencyMember.objects.create(
            agency=self.unlinked_agency,
            user=self.unlinked_agent,
            role=AgencyMember.Role.OWNER,
            is_active=True,
        )
        self.student_user = User.objects.create_user(
            email="student@example.com",
            password=TEST_PASSWORD,
            role=User.Role.STUDENT,
            name="Student One",
        )
        self.student = Student.objects.create(
            user=self.student_user,
            first_name="Student",
            last_name="One",
            email_address="student@example.com",
            date_of_birth=date(2002, 4, 15),
        )
        self.student_identity = StudentIdentity.objects.create(
            student=self.student,
            document_type="PASSPORT",
            issuing_country="India",
            document_number="P111222",
            is_primary_identity_document=True,
        )
        self.direct_user = User.objects.create_user(
            email="direct@example.com",
            password=TEST_PASSWORD,
            role=User.Role.STUDENT,
            name="Direct Student",
        )
        self.direct_student = Student.objects.create(
            user=self.direct_user,
            first_name="Direct",
            last_name="Student",
            email_address="direct@example.com",
            date_of_birth=date(2001, 8, 20),
        )
        self.direct_identity = StudentIdentity.objects.create(
            student=self.direct_student,
            document_type="PASSPORT",
            issuing_country="Canada",
            document_number="C333444",
            is_primary_identity_document=True,
        )
        self.student_link = StudentAgencyLink.objects.create(
            student=self.student,
            agency=self.linked_agency,
            status=StudentAgencyLink.Status.APPROVED,
            allow_submit_on_behalf=False,
        )

        self.uni_user = User.objects.create_user(
            email="uni1@example.com",
            password=TEST_PASSWORD,
            role=User.Role.UNIVERSITY,
            name="Uni One",
        )
        self.university = University.objects.create(
            user=self.uni_user,
            name="Alpha University",
            country="UK",
            state="England",
            status=University.Status.ACTIVE,
        )
        self.department = Department.objects.create(
            university=self.university,
            name="Computer Science",
            code="CS",
            status=Department.Status.ACTIVE,
        )
        self.course = Course.objects.create(
            department=self.department,
            course_name="BSc Computer Science",
            qualification_level=Course.QualificationLevel.UNDERGRADUATE,
            seat_available=25,
            application_start_date=date(2026, 1, 1),
            application_end_date=date(2026, 12, 31),
            status=Course.Status.ACTIVE,
        )

        self.other_uni_user = User.objects.create_user(
            email="uni2@example.com",
            password=TEST_PASSWORD,
            role=User.Role.UNIVERSITY,
            name="Uni Two",
        )
        self.other_university = University.objects.create(
            user=self.other_uni_user,
            name="Beta University",
            country="Canada",
            state="Ontario",
            status=University.Status.ACTIVE,
        )
        self.other_department = Department.objects.create(
            university=self.other_university,
            name="Business",
            code="BUS",
            status=Department.Status.ACTIVE,
        )
        self.other_course = Course.objects.create(
            department=self.other_department,
            course_name="MBA",
            qualification_level=Course.QualificationLevel.POSTGRADUATE,
            seat_available=15,
            application_start_date=date(2026, 1, 1),
            application_end_date=date(2026, 12, 31),
            status=Course.Status.ACTIVE,
        )

        self.own_application = Application.objects.create(
            student=self.student,
            university=self.university,
            course=self.course,
            application_number="APP-OWN",
            intake="September 2026",
            created_by=self.agent,
            agency=self.linked_agency,
        )
        self.direct_application = Application.objects.create(
            student=self.direct_student,
            university=self.other_university,
            course=self.other_course,
            application_number="APP-DIRECT",
            intake="January 2027",
            created_by=self.direct_user,
        )
        self.client = APIClient()

    def attach_doc(
        self,
        application,
        verification_status=Document.VerificationStatus.VERIFIED,
        *,
        include_education=True,
    ):
        id_doc = Document.objects.create(
            student=application.student,
            application=application,
            document_category=Document.DocumentCategory.IDENTITY,
            document_name="Passport",
            document_file=SimpleUploadedFile(
                "passport.pdf",
                b"%PDF-1.4 test document",
                content_type="application/pdf",
            ),
            verification_status=verification_status,
            verified_by=self.agent
            if verification_status != Document.VerificationStatus.PENDING
            else None,
        )
        if include_education:
            course_level = getattr(application.course, "qualification_level", "")
            edu_level = (
                EducationRecord.EducationLevel.UNDERGRADUATE
                if course_level == Course.QualificationLevel.POSTGRADUATE
                else EducationRecord.EducationLevel.POSTGRADUATE
                if course_level == Course.QualificationLevel.DOCTORAL
                else EducationRecord.EducationLevel.SECONDARY
            )
            edu_record = EducationRecord.objects.create(
                student=application.student,
                education_level=edu_level,
                school_name="Test School"
                if edu_level == EducationRecord.EducationLevel.SECONDARY
                else "",
                institution_name=""
                if edu_level == EducationRecord.EducationLevel.SECONDARY
                else "Test University",
                qualification_name="Academic Qualification",
            )
            Document.objects.create(
                student=application.student,
                application=application,
                education_record=edu_record,
                document_category=Document.DocumentCategory.EDUCATION,
                document_name="Academic Transcript",
                document_file=SimpleUploadedFile(
                    "transcript.pdf",
                    b"%PDF-1.4 transcript",
                    content_type="application/pdf",
                ),
                verification_status=verification_status,
                verified_by=self.agent
                if verification_status != Document.VerificationStatus.PENDING
                else None,
            )
        return id_doc

    def test_student_must_apply_through_agency_and_agency_requires_verified_docs(self):
        # Students cannot manage or submit applications without an agency
        self.client.force_authenticate(self.direct_user)
        assert (
            self.client.post(
                "/api/applications/",
                {
                    "university": self.other_university.id,
                    "course": self.other_course.course_id,
                    "intake": "January 2027",
                },
                format="json",
            ).status_code
            == HTTPStatus.FORBIDDEN
        )
        assert (
            self.client.patch(
                f"/api/applications/{self.direct_application.id}/",
                {"notes": "Direct edit blocked"},
                format="json",
            ).status_code
            == HTTPStatus.FORBIDDEN
        )
        assert (
            self.client.delete(
                f"/api/applications/{self.direct_application.id}/",
            ).status_code
            == HTTPStatus.FORBIDDEN
        )
        assert (
            self.client.patch(
                f"/api/applications/{self.direct_application.id}/status/",
                {"new_status": "ready"},
                format="json",
            ).status_code
            == HTTPStatus.FORBIDDEN
        )
        assert (
            self.client.patch(
                f"/api/applications/{self.direct_application.id}/status/",
                {"new_status": "submitted"},
                format="json",
            ).status_code
            == HTTPStatus.FORBIDDEN
        )

        # Agency cannot submit an application with a PENDING document
        self.attach_doc(self.own_application, Document.VerificationStatus.PENDING)
        self.client.force_authenticate(self.agent)
        blocked_submit = self.client.patch(
            f"/api/applications/{self.own_application.id}/status/",
            {"new_status": "submitted"},
            format="json",
        )
        assert blocked_submit.status_code == HTTPStatus.BAD_REQUEST

        # Once verified, agency can request submission and student confirms via one-tap
        self.own_application.documents.update(
            verification_status=Document.VerificationStatus.VERIFIED,
        )
        assert (
            self.client.patch(
                f"/api/applications/{self.own_application.id}/status/",
                {"new_status": "submitted"},
                format="json",
            ).status_code
            == HTTPStatus.OK
        )
        self.client.force_authenticate(self.student_user)
        assert (
            self.client.post(
                f"/api/applications/{self.own_application.id}/confirm-submit/",
                {"remarks": "Confirmed"},
                format="json",
            ).status_code
            == HTTPStatus.OK
        )

    def test_agency_creates_with_provenance_and_submits_linked_only(self):
        self.client.force_authenticate(self.agent)
        # Cannot create for unlinked direct_student
        assert (
            self.client.post(
                "/api/applications/",
                {
                    "student": self.direct_student.id,
                    "university": self.other_university.id,
                    "course": self.other_course.course_id,
                    "intake": "May 2027",
                },
                format="json",
            ).status_code
            == HTTPStatus.BAD_REQUEST
        )

        # Can create draft for approved linked student with provenance recorded
        create_res = self.client.post(
            "/api/applications/",
            {
                "student": self.student.id,
                "university": self.other_university.id,
                "course": self.other_course.course_id,
                "intake": "May 2027",
            },
            format="json",
        )
        assert create_res.status_code == HTTPStatus.CREATED
        assert create_res.data["application_status"] == "draft"
        assert create_res.data["created_by"] == self.agent.id
        assert create_res.data["agency"] == self.linked_agency.id
        assert create_res.data["channel"] == "Agency: Linked Agency"
        app_id = create_res.data["id"]

        # Duplicate blocked for student across agencies
        second_agency = Agency.objects.create(
            name="Second Agency",
            status=Agency.Status.ACTIVE,
        )
        second_agent = User.objects.create_user(
            email="second-agent@example.com",
            password=TEST_PASSWORD,
            role=User.Role.AGENT,
            name="Second Counselor",
        )
        AgencyMember.objects.create(
            agency=second_agency,
            user=second_agent,
            role=AgencyMember.Role.OWNER,
            is_active=True,
        )
        StudentAgencyLink.objects.create(
            student=self.student,
            agency=second_agency,
            status=StudentAgencyLink.Status.APPROVED,
        )
        self.client.force_authenticate(second_agent)
        dup_res = self.client.post(
            "/api/applications/",
            {
                "student": self.student.id,
                "university": self.other_university.id,
                "course": self.other_course.course_id,
                "intake": "may 2027",
            },
            format="json",
        )
        assert dup_res.status_code == HTTPStatus.BAD_REQUEST
        assert str(dup_res.data["existing_application_id"][0]) == str(app_id)

        # Agency cannot set university decisions
        self.client.force_authenticate(self.agent)
        for bad_status in (
            "under_review",
            "more_info",
            "waitlisted",
            "accepted",
            "rejected",
        ):
            assert (
                self.client.patch(
                    f"/api/applications/{app_id}/status/",
                    {"new_status": bad_status, "remarks": "Not allowed"},
                    format="json",
                ).status_code
                == HTTPStatus.FORBIDDEN
            )

        # Draft can be deleted, ready/submitted cannot
        assert (
            self.client.delete(f"/api/applications/{app_id}/").status_code
            == HTTPStatus.NO_CONTENT
        )

        assert (
            self.client.patch(
                f"/api/applications/{self.own_application.id}/status/",
                {"new_status": "ready"},
                format="json",
            ).status_code
            == HTTPStatus.OK
        )
        assert (
            self.client.delete(
                f"/api/applications/{self.own_application.id}/",
            ).status_code
            == HTTPStatus.BAD_REQUEST
        )

    def test_admin_has_no_application_access(self):
        self.client.force_authenticate(self.admin)
        assert self.client.get("/api/applications/").status_code == HTTPStatus.FORBIDDEN
        assert (
            self.client.patch(
                f"/api/applications/{self.own_application.id}/status/",
                {"new_status": "submitted"},
                format="json",
            ).status_code
            == HTTPStatus.FORBIDDEN
        )

    def test_university_decisions_seats_and_superuser_break_glass(self):
        self.student_link.allow_submit_on_behalf = True
        self.student_link.save(update_fields=["allow_submit_on_behalf"])
        self.attach_doc(self.own_application, Document.VerificationStatus.VERIFIED)
        self.client.force_authenticate(self.agent)
        assert (
            self.client.patch(
                f"/api/applications/{self.own_application.id}/status/",
                {"new_status": "submitted"},
                format="json",
            ).status_code
            == HTTPStatus.OK
        )

        self.client.force_authenticate(self.uni_user)
        assert (
            self.client.patch(
                f"/api/applications/{self.own_application.id}/status/",
                {"new_status": "under_review"},
                format="json",
            ).status_code
            == HTTPStatus.OK
        )
        assert (
            self.client.patch(
                f"/api/applications/{self.own_application.id}/status/",
                {
                    "new_status": "waitlisted",
                    "remarks": "Placed on waitlist pending seat review",
                },
                format="json",
            ).status_code
            == HTTPStatus.OK
        )
        self.course.refresh_from_db()
        assert self.course.seat_available == INITIAL_SEAT_AVAILABLE
        assert (
            self.client.patch(
                f"/api/applications/{self.own_application.id}/status/",
                {"new_status": "accepted", "remarks": "Offer issued"},
                format="json",
            ).status_code
            == HTTPStatus.OK
        )
        self.course.refresh_from_db()
        assert self.course.seat_available == EXPECTED_REMAINING_SEATS

        # Superuser break-glass reversal requires remarks and writes history
        self.client.force_authenticate(self.superuser)
        assert (
            self.client.patch(
                f"/api/applications/{self.own_application.id}/status/",
                {"new_status": "under_review", "remarks": ""},
                format="json",
            ).status_code
            == HTTPStatus.BAD_REQUEST
        )
        rev_res = self.client.patch(
            f"/api/applications/{self.own_application.id}/status/",
            {
                "new_status": "under_review",
                "remarks": "Break-glass administrative correction",
            },
            format="json",
        )
        assert rev_res.status_code == HTTPStatus.OK
        assert ApplicationStatusHistory.objects.filter(
            application=self.own_application,
            previous_status="accepted",
            new_status="under_review",
            changed_by=self.superuser,
        ).exists()

    def test_agency_submit_requires_student_confirmation_unless_shortcut_enabled(self):
        self.attach_doc(self.own_application, Document.VerificationStatus.VERIFIED)
        self.client.force_authenticate(self.agent)

        # With allow_submit_on_behalf=False, submit pauses for confirmation
        req_res = self.client.patch(
            f"/api/applications/{self.own_application.id}/status/",
            {"new_status": "submitted"},
            format="json",
        )
        assert req_res.status_code == HTTPStatus.OK
        assert req_res.data["application_status"] == "draft"
        assert req_res.data["awaiting_student_confirmation"]
        assert req_res.data["submit_requested_by"] == self.agent.id

        # Student confirms via one-tap endpoint
        self.client.force_authenticate(self.student_user)
        confirm_res = self.client.post(
            f"/api/applications/{self.own_application.id}/confirm-submit/",
            {"remarks": "Confirmed by applicant"},
            format="json",
        )
        assert confirm_res.status_code == HTTPStatus.OK
        assert confirm_res.data["application_status"] == "submitted"
        assert not confirm_res.data["awaiting_student_confirmation"]
        assert confirm_res.data["submit_confirmed_by"] == self.student_user.id

    def test_primary_identity_required_and_three_layer_duplicate_detection(self):
        # Missing primary identity blocks creating an application (even via agency)
        no_id_user = User.objects.create_user(
            email="noid@example.com",
            password=TEST_PASSWORD,
            role=User.Role.STUDENT,
            name="No ID",
        )
        no_id_student = Student.objects.create(
            user=no_id_user,
            first_name="No",
            last_name="Id",
        )
        StudentAgencyLink.objects.create(
            student=no_id_student,
            agency=self.linked_agency,
            status=StudentAgencyLink.Status.APPROVED,
        )
        self.client.force_authenticate(self.agent)
        missing_id_res = self.client.post(
            "/api/applications/",
            {
                "student": no_id_student.id,
                "university": self.university.id,
                "course": self.course.course_id,
                "intake": "September 2026",
            },
            format="json",
        )
        assert missing_id_res.status_code == HTTPStatus.BAD_REQUEST

        # Layer 1: rejected application keeps blocking same (course, intake)
        self.student_link.allow_submit_on_behalf = True
        self.student_link.save(update_fields=["allow_submit_on_behalf"])
        self.attach_doc(self.own_application, Document.VerificationStatus.VERIFIED)
        self.client.force_authenticate(self.agent)
        self.client.patch(
            f"/api/applications/{self.own_application.id}/status/",
            {"new_status": "submitted"},
            format="json",
        )
        self.client.force_authenticate(self.uni_user)
        self.client.patch(
            f"/api/applications/{self.own_application.id}/status/",
            {"new_status": "under_review"},
            format="json",
        )
        self.client.patch(
            f"/api/applications/{self.own_application.id}/status/",
            {"new_status": "rejected", "remarks": "Does not meet criteria"},
            format="json",
        )
        self.client.force_authenticate(self.agent)
        reapply_same_intake = self.client.post(
            "/api/applications/",
            {
                "student": self.student.id,
                "university": self.university.id,
                "course": self.course.course_id,
                "intake": "September 2026",
            },
            format="json",
        )
        assert reapply_same_intake.status_code == HTTPStatus.BAD_REQUEST

        # Layer 2: normalization blocks duplicate exact (type, country, number),
        # and a second profile sharing email is blocked without leaking existing ID
        dup_user = User.objects.create_user(
            email="shared-contact@example.com",
            password=TEST_PASSWORD,
            role=User.Role.STUDENT,
            name="Duplicate Profile",
        )
        dup_student = Student.objects.create(
            user=dup_user,
            first_name="Student",
            last_name="One",
            email_address="",
            date_of_birth=date(2002, 4, 15),
        )
        StudentAgencyLink.objects.create(
            student=dup_student,
            agency=self.linked_agency,
            status=StudentAgencyLink.Status.APPROVED,
            allow_submit_on_behalf=True,
        )
        # Verify StudentIdentity normalizes " p 111222 " -> "P111222" and blocks dup
        with pytest.raises(IntegrityError), transaction.atomic():
            StudentIdentity.objects.create(
                student=dup_student,
                document_type="passport",
                issuing_country="india",
                document_number=" p 111222 ",
                is_primary_identity_document=True,
            )

        # Give dup_student its own passport while matching self.student.email_address
        self.student.email_address = "shared-contact@example.com"
        self.student.save(update_fields=["email_address"])
        StudentIdentity.objects.create(
            student=dup_student,
            document_type="PASSPORT",
            issuing_country="UK",
            document_number=" uk 998877 ",
            is_primary_identity_document=True,
        )
        assert dup_student.identity_documents.first().document_number == "UK998877"

        self.client.force_authenticate(self.agent)
        layer2_res = self.client.post(
            "/api/applications/",
            {
                "student": dup_student.id,
                "university": self.university.id,
                "course": self.course.course_id,
                "intake": "September 2026",
            },
            format="json",
        )
        assert layer2_res.status_code == HTTPStatus.BAD_REQUEST
        assert "existing_application_id" not in layer2_res.data

        # Layer 3: applying to another course at same university triggers dup badge
        second_course = Course.objects.create(
            department=self.department,
            course_name="MSc AI",
            qualification_level=Course.QualificationLevel.POSTGRADUATE,
            seat_available=10,
            application_start_date=date(2026, 1, 1),
            application_end_date=date(2026, 12, 31),
            status=Course.Status.ACTIVE,
        )
        diff_course_res = self.client.post(
            "/api/applications/",
            {
                "student": dup_student.id,
                "university": self.university.id,
                "course": second_course.course_id,
                "intake": "September 2026",
            },
            format="json",
        )
        assert diff_course_res.status_code == HTTPStatus.CREATED
        second_app = Application.objects.get(pk=diff_course_res.data["id"])
        self.attach_doc(second_app, Document.VerificationStatus.VERIFIED)
        assert (
            self.client.patch(
                f"/api/applications/{second_app.id}/status/",
                {"new_status": "submitted"},
                format="json",
            ).status_code
            == HTTPStatus.OK
        )

        self.client.force_authenticate(self.uni_user)
        uni_list = self.client.get("/api/applications/")
        assert uni_list.status_code == HTTPStatus.OK
        by_id = {item["id"]: item for item in uni_list.data}
        assert by_id[second_app.id]["possible_duplicate"]
        assert by_id[second_app.id]["duplicate_signals"]

    def test_catalog_filters_country_state_level_intake_and_already_applied(self):
        self.client.force_authenticate(self.student_user)
        res = self.client.get(
            "/api/applications/catalog/courses/?country=UK&state=England&qualification_level=Undergraduate&intake=September%202026",
        )
        assert res.status_code == HTTPStatus.OK
        assert len(res.data) == 1
        assert res.data[0]["course_id"] == self.course.course_id
        assert res.data[0]["university_state"] == "England"
        assert res.data[0]["already_applied"]

    def test_application_intake_is_automatically_populated_from_course(self):
        intake_course = Course.objects.create(
            department=self.department,
            course_name="MSc Data Engineering",
            qualification_level=Course.QualificationLevel.POSTGRADUATE,
            seat_available=20,
            application_start_date=date(2026, 12, 3),
            application_end_date=date(2027, 1, 16),
            intake="Spring 2027",
            status=Course.Status.ACTIVE,
        )
        self.client.force_authenticate(self.agent)
        create_res = self.client.post(
            "/api/applications/",
            {
                "student": self.student.id,
                "university": self.university.id,
                "course": intake_course.course_id,
            },
            format="json",
        )
        assert create_res.status_code == HTTPStatus.CREATED, create_res.data
        assert create_res.data["intake"] == "Spring 2027"

        catalog_res = self.client.get(
            f"/api/applications/catalog/courses/?university={self.university.id}&student={self.student.id}",
        )
        assert catalog_res.status_code == HTTPStatus.OK
        by_course = {item["course_id"]: item for item in catalog_res.data}
        assert by_course[intake_course.course_id]["intake"] == "Spring 2027"
        assert by_course[intake_course.course_id]["already_applied"]

    def test_submission_enforces_attached_identity_and_course_matched_education(self):
        pg_course = Course.objects.create(
            department=self.department,
            course_name="Master of Computing",
            qualification_level=Course.QualificationLevel.POSTGRADUATE,
            seat_available=15,
            application_start_date=date(2026, 1, 1),
            application_end_date=date(2026, 12, 31),
            intake="September 2026",
            status=Course.Status.ACTIVE,
        )
        self.student_link.allow_submit_on_behalf = True
        self.student_link.save(update_fields=["allow_submit_on_behalf"])

        self.client.force_authenticate(self.agent)
        create_res = self.client.post(
            "/api/applications/",
            {
                "student": self.student.id,
                "university": self.university.id,
                "course": pg_course.course_id,
            },
            format="json",
        )
        assert create_res.status_code == HTTPStatus.CREATED
        app_id = create_res.data["id"]
        assert create_res.data["course_qualification_level"] == "Postgraduate"
        assert (
            create_res.data["document_requirements"]["education"]["recommended_level"]
            == "UNDERGRADUATE"
        )
        assert not create_res.data["document_requirements"]["identity"]["attached"]
        assert not create_res.data["document_requirements"]["education"]["attached"]

        # Attach only SECONDARY education -> fails missing Identity & PG mismatch
        sec_record = EducationRecord.objects.create(
            student=self.student,
            education_level=EducationRecord.EducationLevel.SECONDARY,
            school_name="High School",
            qualification_name="Grade 12",
        )
        sec_doc = Document.objects.create(
            student=self.student,
            application_id=app_id,
            education_record=sec_record,
            document_category=Document.DocumentCategory.EDUCATION,
            document_name="High School Cert",
            document_file=SimpleUploadedFile(
                "hs.pdf",
                b"%PDF-1.4 hs",
                content_type="application/pdf",
            ),
            verification_status=Document.VerificationStatus.VERIFIED,
            verified_by=self.agent,
        )
        no_id_submit = self.client.patch(
            f"/api/applications/{app_id}/status/",
            {"new_status": "submitted"},
            format="json",
        )
        assert no_id_submit.status_code == HTTPStatus.BAD_REQUEST

        # Attach verified IDENTITY, still SECONDARY education -> blocked for PG course
        Document.objects.create(
            student=self.student,
            application_id=app_id,
            document_category=Document.DocumentCategory.IDENTITY,
            document_name="Passport Scan",
            document_file=SimpleUploadedFile(
                "id.pdf",
                b"%PDF-1.4 id",
                content_type="application/pdf",
            ),
            verification_status=Document.VerificationStatus.VERIFIED,
            verified_by=self.agent,
        )
        wrong_edu_submit = self.client.patch(
            f"/api/applications/{app_id}/status/",
            {"new_status": "submitted"},
            format="json",
        )
        assert wrong_edu_submit.status_code == HTTPStatus.BAD_REQUEST
        assert "Undergraduate" in str(wrong_edu_submit.data)
        sec_doc.delete()

        # Student uploads & attaches UNDERGRADUATE education via upload-with-details
        self.client.force_authenticate(self.student.user)
        ug_upload = self.client.post(
            "/api/documents/upload-with-details/",
            {
                "student": self.student.id,
                "application": app_id,
                "document_category": "EDUCATION",
                "document_name": "BSc Transcript",
                "document_file": SimpleUploadedFile(
                    "bsc.pdf",
                    b"%PDF-1.4 bsc",
                    content_type="application/pdf",
                ),
                "details": json.dumps(
                    {
                        "education_level": "UNDERGRADUATE",
                        "institution_name": "City University",
                        "qualification_name": "BSc CS",
                    },
                ),
            },
            format="multipart",
        )
        assert ug_upload.status_code == HTTPStatus.CREATED, ug_upload.data
        ug_doc_id = ug_upload.data["id"]

        self.client.force_authenticate(self.agent)

        # Unverified UNDERGRADUATE document still blocks submission
        unverified_submit = self.client.patch(
            f"/api/applications/{app_id}/status/",
            {"new_status": "submitted"},
            format="json",
        )
        assert unverified_submit.status_code == HTTPStatus.BAD_REQUEST

        # Verify UNDERGRADUATE document -> submission succeeds!
        verify_res = self.client.patch(
            f"/api/documents/{ug_doc_id}/verification/",
            {"verification_status": "VERIFIED"},
            format="json",
        )
        assert verify_res.status_code == HTTPStatus.OK

        ok_submit = self.client.patch(
            f"/api/applications/{app_id}/status/",
            {"new_status": "submitted"},
            format="json",
        )
        assert ok_submit.status_code == HTTPStatus.OK, ok_submit.data
        assert ok_submit.data["application_status"] == "submitted"

    def test_existing_documents_and_education_records_reuse(
        self,
    ):
        self.student_link.allow_submit_on_behalf = True
        self.student_link.save(update_fields=["allow_submit_on_behalf"])

        second_course = Course.objects.create(
            department=self.department,
            course_name="BSc Software Engineering",
            qualification_level=Course.QualificationLevel.UNDERGRADUATE,
            seat_available=25,
            application_start_date=date(2026, 1, 1),
            application_end_date=date(2026, 12, 31),
            intake="Spring 2027",
            status=Course.Status.ACTIVE,
        )
        third_course = Course.objects.create(
            department=self.department,
            course_name="BSc AI",
            qualification_level=Course.QualificationLevel.UNDERGRADUATE,
            seat_available=25,
            application_start_date=date(2026, 1, 1),
            application_end_date=date(2026, 12, 31),
            intake="Spring 2027",
            status=Course.Status.ACTIVE,
        )

        # Create one verified Identity doc + Secondary Education record & verified doc
        shared_id_doc = Document.objects.create(
            student=self.student,
            document_category=Document.DocumentCategory.IDENTITY,
            document_name="Shared Passport",
            document_file=SimpleUploadedFile(
                "shared_id.pdf",
                b"%PDF-1.4 id",
                content_type="application/pdf",
            ),
            verification_status=Document.VerificationStatus.VERIFIED,
            verified_by=self.agent,
        )
        shared_edu_rec = EducationRecord.objects.create(
            student=self.student,
            education_level=EducationRecord.EducationLevel.SECONDARY,
            school_name="Model High School",
            qualification_name="12th Board",
        )
        shared_edu_doc = Document.objects.create(
            student=self.student,
            education_record=shared_edu_rec,
            document_category=Document.DocumentCategory.EDUCATION,
            document_name="Shared 12th Certificate",
            document_file=SimpleUploadedFile(
                "shared_12th.pdf",
                b"%PDF-1.4 edu",
                content_type="application/pdf",
            ),
            verification_status=Document.VerificationStatus.VERIFIED,
            verified_by=self.agent,
        )

        self.client.force_authenticate(self.agent)
        # Create App 1 referencing existing documents & selected education record
        app1_res = self.client.post(
            "/api/applications/",
            {
                "student": self.student.id,
                "university": self.university.id,
                "course": second_course.course_id,
                "selected_education_ids": [shared_edu_rec.id],
                "attachment_items": [
                    {
                        "document_id": shared_id_doc.id,
                        "requirement_key": "identity_proof",
                    },
                    {
                        "document_id": shared_edu_doc.id,
                        "requirement_key": "twelfth_certificate",
                        "education_record_id": shared_edu_rec.id,
                    },
                ],
            },
            format="json",
        )
        assert app1_res.status_code == HTTPStatus.CREATED, app1_res.data
        app1_id = app1_res.data["id"]
        assert app1_res.data["selected_education_records"] == [shared_edu_rec.id]
        assert app1_res.data["document_requirements"]["ready_to_submit"]

        # Create App 2 referencing the SAME repository documents without detaching
        app2_res = self.client.post(
            "/api/applications/",
            {
                "student": self.student.id,
                "university": self.university.id,
                "course": third_course.course_id,
                "selected_education_ids": [shared_edu_rec.id],
                "attachment_items": [
                    {
                        "document_id": shared_id_doc.id,
                        "requirement_key": "identity_proof",
                    },
                    {
                        "document_id": shared_edu_doc.id,
                        "requirement_key": "twelfth_certificate",
                        "education_record_id": shared_edu_rec.id,
                    },
                ],
            },
            format="json",
        )
        assert app2_res.status_code == HTTPStatus.CREATED, app2_res.data
        app2_id = app2_res.data["id"]

        # Verify BOTH applications can submit independently using shared documents
        assert (
            self.client.patch(
                f"/api/applications/{app1_id}/status/",
                {"new_status": "submitted"},
                format="json",
            ).status_code
            == HTTPStatus.OK
        )
        assert (
            self.client.patch(
                f"/api/applications/{app2_id}/status/",
                {"new_status": "submitted"},
                format="json",
            ).status_code
            == HTTPStatus.OK
        )

        # Verify both applications still list both attached documents
        app1_docs = self.client.get(f"/api/documents/?application={app1_id}")
        app2_docs = self.client.get(f"/api/documents/?application={app2_id}")
        app1_list = (
            app1_docs.data["results"]
            if isinstance(app1_docs.data, dict)
            else app1_docs.data
        )
        app2_list = (
            app2_docs.data["results"]
            if isinstance(app2_docs.data, dict)
            else app2_docs.data
        )
        assert len(app1_list) == EXPECTED_ATTACHED_COUNT
        assert len(app2_list) == EXPECTED_ATTACHED_COUNT

    def test_upload_education_with_board_registration_and_sync_attachment_removal(self):

        Document.objects.create(
            student=self.student,
            document_category=Document.DocumentCategory.IDENTITY,
            document_name="Aadhaar Card",
            document_file=SimpleUploadedFile(
                "aadhaar.pdf",
                b"%PDF-1.4 aadhaar",
                content_type="application/pdf",
            ),
            verification_status=Document.VerificationStatus.VERIFIED,
            verified_by=self.agent,
        )

        self.client.force_authenticate(self.student.user)
        hs_upload = self.client.post(
            "/api/documents/upload-with-details/",
            {
                "student": self.student.id,
                "document_category": "EDUCATION",
                "document_name": "Higher Secondary Certificate",
                "document_file": SimpleUploadedFile(
                    "hs.pdf",
                    b"%PDF-1.4 hs",
                    content_type="application/pdf",
                ),
                "details": json.dumps(
                    {
                        "education_level": "SECONDARY",
                        "qualification_name": "Higher Secondary",
                        "institution_name": "St. Mary's Higher Secondary School",
                        "board_university": "Kerala State Board",
                        "registration_number": "HS123456",
                        "completion_date": "2021-06-01",
                        "grade_percentage_score": "92%",
                    },
                ),
            },
            format="multipart",
        )
        assert hs_upload.status_code == HTTPStatus.CREATED, hs_upload.data
        edu_rec = EducationRecord.objects.get(pk=hs_upload.data["education_record"])
        assert edu_rec.school_name == "St. Mary's Higher Secondary School"
        assert edu_rec.board_university == "Kerala State Board"
        assert edu_rec.registration_number == "HS123456"

        support_doc = Document.objects.create(
            student=self.student,
            document_category=Document.DocumentCategory.SUPPORTING,
            document_name="Transfer Certificate",
            document_file=SimpleUploadedFile(
                "tc.pdf",
                b"%PDF-1.4 tc",
                content_type="application/pdf",
            ),
        )
        new_course = Course.objects.create(
            department=self.department,
            course_name="BTech Computer Science",
            qualification_level=Course.QualificationLevel.UNDERGRADUATE,
            seat_available=30,
            application_start_date=date(2026, 1, 1),
            application_end_date=date(2026, 12, 31),
            intake="December 2026",
            status=Course.Status.ACTIVE,
        )
        self.client.force_authenticate(self.agent)
        draft_res = self.client.post(
            "/api/applications/",
            {
                "student": self.student.id,
                "university": self.university.id,
                "course": new_course.course_id,
                "selected_education_ids": [edu_rec.id],
                "attachment_items": [
                    {
                        "document_id": hs_upload.data["id"],
                        "requirement_key": "higher_secondary",
                        "education_record_id": edu_rec.id,
                    },
                    {
                        "document_id": support_doc.id,
                        "requirement_key": "transfer_certificate",
                    },
                ],
            },
            format="json",
        )
        assert draft_res.status_code == HTTPStatus.CREATED, draft_res.data
        draft_id = draft_res.data["id"]
        assert len(draft_res.data["attachments"]) == EXPECTED_ATTACHED_COUNT

        # Removing doc from attachment_items on PATCH removes ApplicationDocument row
        patch_res = self.client.patch(
            f"/api/applications/{draft_id}/",
            {
                "attachment_items": [
                    {
                        "document_id": hs_upload.data["id"],
                        "requirement_key": "higher_secondary",
                        "education_record_id": edu_rec.id,
                    },
                ],
            },
            format="json",
        )
        assert patch_res.status_code == HTTPStatus.OK, patch_res.data
        assert len(patch_res.data["attachments"]) == 1
        assert patch_res.data["attachments"][0]["document"] == hs_upload.data["id"]

    def test_form_options_api_and_database_driven_education_selection(self):
        self.student_link.allow_submit_on_behalf = True
        self.student_link.save(update_fields=["allow_submit_on_behalf"])

        sslc_rec = EducationRecord.objects.create(
            student=self.student,
            education_level=EducationRecord.EducationLevel.SSLC,
            school_name="Town High School",
            qualification_name="SSLC",
            board_university="Kerala Board",
            registration_number="SSLC001",
            completion_date=date(2019, 6, 1),
            grade_percentage_score="90%",
        )
        ug_rec = EducationRecord.objects.create(
            student=self.student,
            education_level=EducationRecord.EducationLevel.UNDERGRADUATE,
            institution_name="MG University College",
            qualification_name="BSc Computer Science",
            board_university="MG University",
            field_of_study="Computer Science",
            completion_date=date(2024, 6, 1),
            grade_percentage_score="8.6 CGPA",
        )
        other_student_rec = EducationRecord.objects.create(
            student=self.direct_student,
            education_level=EducationRecord.EducationLevel.UNDERGRADUATE,
            institution_name="Other College",
            qualification_name="BCom",
        )
        verified_id = Document.objects.create(
            student=self.student,
            document_category=Document.DocumentCategory.IDENTITY,
            document_name="Aadhaar Card",
            document_file=SimpleUploadedFile(
                "aadhaar.pdf",
                b"%PDF-1.4 id",
                content_type="application/pdf",
            ),
            verification_status=Document.VerificationStatus.VERIFIED,
            verified_by=self.agent,
        )

        self.client.force_authenticate(self.agent)

        # Unfiltered call detects student's highest current_education_level
        opts_res = self.client.get(
            f"/api/applications/form-options/?student={self.student.id}",
        )
        assert opts_res.status_code == HTTPStatus.OK, opts_res.data
        assert opts_res.data["current_education_level"] == "UNDERGRADUATE"
        assert [r["id"] for r in opts_res.data["education_qualifications"]] == [
            ug_rec.id,
        ]
        assert (
            len(opts_res.data["identity_document_types"]) >= MIN_IDENTITY_DOC_TYPE_COUNT
        )
        assert (
            len(opts_res.data["supporting_document_types"])
            == EXPECTED_SUPPORTING_DOC_TYPE_COUNT
        )

        # Dependent filtering by SSLC returns only SSLC record
        sslc_opts = self.client.get(
            f"/api/applications/form-options/?student={self.student.id}"
            "&education_level=SSLC",
        )
        assert sslc_opts.status_code == HTTPStatus.OK
        assert [r["id"] for r in sslc_opts.data["education_qualifications"]] == [
            sslc_rec.id,
        ]
        assert "Town High School" in sslc_opts.data["dependent_options"]["institutions"]

        # Cross-student EducationRecord ID is rejected
        bad_app = self.client.post(
            "/api/applications/",
            {
                "student": self.student.id,
                "university": self.university.id,
                "course": self.course.course_id,
                "selected_education_ids": [other_student_rec.id],
                "attachment_items": [
                    {
                        "document_id": verified_id.id,
                        "requirement_key": "identity_proof",
                    },
                ],
            },
            format="json",
        )
        assert bad_app.status_code == HTTPStatus.BAD_REQUEST
        assert "selected_education_ids" in bad_app.data

        # Valid DB-driven education selection without Education PDF submits cleanly
        pg_course = Course.objects.create(
            department=self.department,
            course_name="MSc Data Science",
            qualification_level=Course.QualificationLevel.POSTGRADUATE,
            seat_available=20,
            application_start_date=date(2026, 1, 1),
            application_end_date=date(2026, 12, 31),
            intake="Fall 2026",
            status=Course.Status.ACTIVE,
        )
        ok_app = self.client.post(
            "/api/applications/",
            {
                "student": self.student.id,
                "university": self.university.id,
                "course": pg_course.course_id,
                "selected_education_ids": [ug_rec.id],
                "attachment_items": [
                    {
                        "document_id": verified_id.id,
                        "requirement_key": "identity_proof",
                    },
                ],
            },
            format="json",
        )
        assert ok_app.status_code == HTTPStatus.CREATED, ok_app.data
        assert ok_app.data["document_requirements"]["ready_to_submit"]
        submit_res = self.client.patch(
            f"/api/applications/{ok_app.data['id']}/status/",
            {"new_status": "submitted"},
            format="json",
        )
        assert submit_res.status_code == HTTPStatus.OK, submit_res.data
        assert submit_res.data["application_status"] == "submitted"


    def test_import_from_api_requires_agency_or_university_and_proxies_request(self):
        app = Application.objects.create(
            student=self.student,
            university=self.university,
            course=self.course,
            intake="Fall 2026",
            application_status="submitted",
        )

        # Student cannot call external API import endpoint
        self.client.force_authenticate(user=self.student_user)
        student_res = self.client.post(
            f"/api/applications/{app.id}/import-from-api/",
            {
                "provider": "digilocker",
                "api_url": "https://api.example.com/verify",
                "external_reference": "DL-1234",
            },
            format="json",
        )
        assert student_res.status_code == HTTPStatus.FORBIDDEN

        # Invalid URL is rejected
        self.client.force_authenticate(user=self.agent)
        bad_url_res = self.client.post(
            f"/api/applications/{app.id}/import-from-api/",
            {
                "provider": "digilocker",
                "api_url": "ftp://invalid.example.com",
                "external_reference": "DL-1234",
            },
            format="json",
        )
        assert bad_url_res.status_code == HTTPStatus.BAD_REQUEST

        # Agent succeeds when external API returns JSON
        fake_response = MagicMock()
        fake_response.status = 200
        fake_response.read.return_value = json.dumps(
            {"verified": True, "match_score": 100},
        ).encode("utf-8")
        fake_response.__enter__.return_value = fake_response
        fake_response.__exit__.return_value = False

        with patch("urllib.request.urlopen", return_value=fake_response) as mock_open:
            ok_res = self.client.post(
                f"/api/applications/{app.id}/import-from-api/",
                {
                    "provider": "digilocker",
                    "api_url": "https://api.example.com/verify",
                    "external_reference": "DL-1234",
                    "api_key": "secret-token",
                },
                format="json",
            )

        assert ok_res.status_code == HTTPStatus.OK, ok_res.data
        assert ok_res.data["connected"] is True
        assert ok_res.data["remote_status"] == HTTPStatus.OK
        assert ok_res.data["external_response"] == {
            "verified": True,
            "match_score": 100,
        }
        mock_open.assert_called_once()

        # Empty body uses EXTERNAL_VERIFICATION_API_URL from settings
        with (
            override_settings(
                EXTERNAL_VERIFICATION_API_URL="https://env-api.example.com/import",
                EXTERNAL_VERIFICATION_API_KEY="env-secret",
            ),
            patch("urllib.request.urlopen", return_value=fake_response) as env_mock,
        ):
            env_res = self.client.post(
                f"/api/applications/{app.id}/import-from-api/",
                {},
                format="json",
            )

        assert env_res.status_code == HTTPStatus.OK, env_res.data
        assert env_res.data["connected"] is True
        env_mock.assert_called_once()
