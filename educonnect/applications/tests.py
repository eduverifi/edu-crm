import tempfile
from datetime import date

from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import TestCase, override_settings
from rest_framework.test import APIClient

from educonnect.agencies.models import Agency, AgencyMember
from educonnect.courses.models import Course
from educonnect.departments.models import Department
from educonnect.documents.models import Document
from educonnect.students.models import Student, StudentAgencyLink, StudentIdentity
from educonnect.universities.models import University
from educonnect.users.models import User

from .models import Application, ApplicationStatusHistory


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
            password="test-password",
            role=User.Role.ADMIN,
            name="Admin User",
        )
        self.superuser = User.objects.create_superuser(
            email="super@example.com",
            password="test-password",
        )
        self.agent = User.objects.create_user(
            email="agent@example.com",
            password="test-password",
            role=User.Role.AGENT,
            name="Linked Counselor",
        )
        self.linked_agency = Agency.objects.create(name="Linked Agency", status=Agency.Status.ACTIVE)
        AgencyMember.objects.create(
            agency=self.linked_agency,
            user=self.agent,
            role=AgencyMember.Role.OWNER,
            is_active=True,
        )
        self.unlinked_agent = User.objects.create_user(
            email="unlinked-agent@example.com",
            password="test-password",
            role=User.Role.AGENT,
            name="Unlinked Counselor",
        )
        self.unlinked_agency = Agency.objects.create(name="Unlinked Agency", status=Agency.Status.ACTIVE)
        AgencyMember.objects.create(
            agency=self.unlinked_agency,
            user=self.unlinked_agent,
            role=AgencyMember.Role.OWNER,
            is_active=True,
        )
        self.student_user = User.objects.create_user(
            email="student@example.com",
            password="test-password",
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
            password="test-password",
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
            password="test-password",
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
            password="test-password",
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

    def attach_doc(self, application, verification_status=Document.VerificationStatus.VERIFIED):
        return Document.objects.create(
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
            verified_by=self.agent if verification_status != Document.VerificationStatus.PENDING else None,
        )

    def test_student_must_apply_through_agency_and_agency_requires_verified_docs(self):
        # Students cannot create, edit, delete, or directly submit applications without an agency
        self.client.force_authenticate(self.direct_user)
        self.assertEqual(
            self.client.post(
                "/api/applications/",
                {
                    "university": self.other_university.id,
                    "course": self.other_course.course_id,
                    "intake": "January 2027",
                },
                format="json",
            ).status_code,
            403,
        )
        self.assertEqual(
            self.client.patch(
                f"/api/applications/{self.direct_application.id}/",
                {"notes": "Direct edit blocked"},
                format="json",
            ).status_code,
            403,
        )
        self.assertEqual(
            self.client.delete(f"/api/applications/{self.direct_application.id}/").status_code,
            403,
        )
        self.assertEqual(
            self.client.patch(
                f"/api/applications/{self.direct_application.id}/status/",
                {"new_status": "ready"},
                format="json",
            ).status_code,
            403,
        )
        self.assertEqual(
            self.client.patch(
                f"/api/applications/{self.direct_application.id}/status/",
                {"new_status": "submitted"},
                format="json",
            ).status_code,
            403,
        )

        # Agency cannot submit an application with a PENDING document
        pending_doc = self.attach_doc(self.own_application, Document.VerificationStatus.PENDING)
        self.client.force_authenticate(self.agent)
        blocked_submit = self.client.patch(
            f"/api/applications/{self.own_application.id}/status/",
            {"new_status": "submitted"},
            format="json",
        )
        self.assertEqual(blocked_submit.status_code, 400)

        # Once verified, agency can request submission and student confirms via one-tap
        pending_doc.verification_status = Document.VerificationStatus.VERIFIED
        pending_doc.save(update_fields=["verification_status"])
        self.assertEqual(
            self.client.patch(
                f"/api/applications/{self.own_application.id}/status/",
                {"new_status": "submitted"},
                format="json",
            ).status_code,
            200,
        )
        self.client.force_authenticate(self.student_user)
        self.assertEqual(
            self.client.post(
                f"/api/applications/{self.own_application.id}/confirm-submit/",
                {"remarks": "Confirmed"},
                format="json",
            ).status_code,
            200,
        )

    def test_agency_creates_with_provenance_and_submits_linked_only(self):
        self.client.force_authenticate(self.agent)
        # Cannot create for unlinked direct_student
        self.assertEqual(
            self.client.post(
                "/api/applications/",
                {
                    "student": self.direct_student.id,
                    "university": self.other_university.id,
                    "course": self.other_course.course_id,
                    "intake": "May 2027",
                },
                format="json",
            ).status_code,
            400,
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
        self.assertEqual(create_res.status_code, 201)
        self.assertEqual(create_res.data["application_status"], "draft")
        self.assertEqual(create_res.data["created_by"], self.agent.id)
        self.assertEqual(create_res.data["agency"], self.linked_agency.id)
        self.assertEqual(create_res.data["channel"], "Agency: Linked Agency")
        app_id = create_res.data["id"]

        # Duplicate blocked for student across agencies
        second_agency = Agency.objects.create(name="Second Agency", status=Agency.Status.ACTIVE)
        second_agent = User.objects.create_user(
            email="second-agent@example.com",
            password="test-password",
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
        self.assertEqual(dup_res.status_code, 400)
        self.assertEqual(str(dup_res.data["existing_application_id"][0]), str(app_id))

        # Agency cannot set university decisions
        self.client.force_authenticate(self.agent)
        for bad_status in ("under_review", "more_info", "accepted", "rejected"):
            self.assertEqual(
                self.client.patch(
                    f"/api/applications/{app_id}/status/",
                    {"new_status": bad_status, "remarks": "Not allowed"},
                    format="json",
                ).status_code,
                403,
            )

        # Draft can be deleted, ready/submitted cannot
        self.assertEqual(self.client.delete(f"/api/applications/{app_id}/").status_code, 204)

        self.assertEqual(
            self.client.patch(
                f"/api/applications/{self.own_application.id}/status/",
                {"new_status": "ready"},
                format="json",
            ).status_code,
            200,
        )
        self.assertEqual(
            self.client.delete(f"/api/applications/{self.own_application.id}/").status_code,
            400,
        )

    def test_admin_has_no_application_access(self):
        self.client.force_authenticate(self.admin)
        self.assertEqual(self.client.get("/api/applications/").status_code, 403)
        self.assertEqual(
            self.client.patch(
                f"/api/applications/{self.own_application.id}/status/",
                {"new_status": "submitted"},
                format="json",
            ).status_code,
            403,
        )

    def test_university_decisions_seats_and_superuser_break_glass(self):
        self.student_link.allow_submit_on_behalf = True
        self.student_link.save(update_fields=["allow_submit_on_behalf"])
        self.attach_doc(self.own_application, Document.VerificationStatus.VERIFIED)
        self.client.force_authenticate(self.agent)
        self.assertEqual(
            self.client.patch(
                f"/api/applications/{self.own_application.id}/status/",
                {"new_status": "submitted"},
                format="json",
            ).status_code,
            200,
        )

        self.client.force_authenticate(self.uni_user)
        self.assertEqual(
            self.client.patch(
                f"/api/applications/{self.own_application.id}/status/",
                {"new_status": "under_review"},
                format="json",
            ).status_code,
            200,
        )
        self.assertEqual(
            self.client.patch(
                f"/api/applications/{self.own_application.id}/status/",
                {"new_status": "accepted", "remarks": "Offer issued"},
                format="json",
            ).status_code,
            200,
        )
        self.course.refresh_from_db()
        self.assertEqual(self.course.seat_available, 24)

        # Superuser break-glass reversal requires remarks and writes history
        self.client.force_authenticate(self.superuser)
        self.assertEqual(
            self.client.patch(
                f"/api/applications/{self.own_application.id}/status/",
                {"new_status": "under_review", "remarks": ""},
                format="json",
            ).status_code,
            400,
        )
        rev_res = self.client.patch(
            f"/api/applications/{self.own_application.id}/status/",
            {"new_status": "under_review", "remarks": "Break-glass administrative correction"},
            format="json",
        )
        self.assertEqual(rev_res.status_code, 200)
        self.assertTrue(
            ApplicationStatusHistory.objects.filter(
                application=self.own_application,
                previous_status="accepted",
                new_status="under_review",
                changed_by=self.superuser,
            ).exists(),
        )

    def test_agency_submit_requires_student_confirmation_unless_shortcut_enabled(self):
        self.attach_doc(self.own_application, Document.VerificationStatus.VERIFIED)
        self.client.force_authenticate(self.agent)

        # With allow_submit_on_behalf=False, submit pauses at awaiting_student_confirmation
        req_res = self.client.patch(
            f"/api/applications/{self.own_application.id}/status/",
            {"new_status": "submitted"},
            format="json",
        )
        self.assertEqual(req_res.status_code, 200)
        self.assertEqual(req_res.data["application_status"], "draft")
        self.assertTrue(req_res.data["awaiting_student_confirmation"])
        self.assertEqual(req_res.data["submit_requested_by"], self.agent.id)

        # Student confirms via one-tap endpoint
        self.client.force_authenticate(self.student_user)
        confirm_res = self.client.post(
            f"/api/applications/{self.own_application.id}/confirm-submit/",
            {"remarks": "Confirmed by applicant"},
            format="json",
        )
        self.assertEqual(confirm_res.status_code, 200)
        self.assertEqual(confirm_res.data["application_status"], "submitted")
        self.assertFalse(confirm_res.data["awaiting_student_confirmation"])
        self.assertEqual(confirm_res.data["submit_confirmed_by"], self.student_user.id)

    def test_primary_identity_required_and_three_layer_duplicate_detection(self):
        # Missing primary identity blocks creating an application (even through an agency)
        no_id_user = User.objects.create_user(
            email="noid@example.com",
            password="test-password",
            role=User.Role.STUDENT,
            name="No ID",
        )
        no_id_student = Student.objects.create(user=no_id_user, first_name="No", last_name="Id")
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
        self.assertEqual(missing_id_res.status_code, 400)

        # Layer 1: rejected application keeps blocking same (course, intake)
        self.student_link.allow_submit_on_behalf = True
        self.student_link.save(update_fields=["allow_submit_on_behalf"])
        self.attach_doc(self.own_application, Document.VerificationStatus.VERIFIED)
        self.client.force_authenticate(self.agent)
        self.client.patch(f"/api/applications/{self.own_application.id}/status/", {"new_status": "submitted"}, format="json")
        self.client.force_authenticate(self.uni_user)
        self.client.patch(f"/api/applications/{self.own_application.id}/status/", {"new_status": "under_review"}, format="json")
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
        self.assertEqual(reapply_same_intake.status_code, 400)

        # Layer 2: normalization prevents creating duplicate exact (type, country, number) even with spaces/case,
        # and a second profile sharing applicant email is blocked at Layer 2 without leaking existing_application_id
        dup_user = User.objects.create_user(
            email="shared-contact@example.com",
            password="test-password",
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
        # Verify StudentIdentity normalizes " p 111222 " -> "P111222" and blocks duplicate
        from django.db import IntegrityError, transaction

        with self.assertRaises(IntegrityError):
            with transaction.atomic():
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
        self.assertEqual(dup_student.identity_documents.first().document_number, "UK998877")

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
        self.assertEqual(layer2_res.status_code, 400)
        self.assertNotIn("existing_application_id", layer2_res.data)

        # Layer 3: applying to a different course at same university triggers University possible_duplicate badge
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
        self.assertEqual(diff_course_res.status_code, 201)
        second_app = Application.objects.get(pk=diff_course_res.data["id"])
        self.attach_doc(second_app, Document.VerificationStatus.VERIFIED)
        self.assertEqual(
            self.client.patch(
                f"/api/applications/{second_app.id}/status/",
                {"new_status": "submitted"},
                format="json",
            ).status_code,
            200,
        )

        self.client.force_authenticate(self.uni_user)
        uni_list = self.client.get("/api/applications/")
        self.assertEqual(uni_list.status_code, 200)
        by_id = {item["id"]: item for item in uni_list.data}
        self.assertTrue(by_id[second_app.id]["possible_duplicate"])
        self.assertTrue(by_id[second_app.id]["duplicate_signals"])

    def test_catalog_filters_country_state_level_intake_and_already_applied(self):
        self.client.force_authenticate(self.student_user)
        res = self.client.get(
            "/api/applications/catalog/courses/?country=UK&state=England&qualification_level=Undergraduate&intake=September%202026",
        )
        self.assertEqual(res.status_code, 200)
        self.assertEqual(len(res.data), 1)
        self.assertEqual(res.data[0]["course_id"], self.course.course_id)
        self.assertEqual(res.data[0]["university_state"], "England")
        self.assertTrue(res.data[0]["already_applied"])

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
        self.assertEqual(create_res.status_code, 201, create_res.data)
        self.assertEqual(create_res.data["intake"], "Spring 2027")

        catalog_res = self.client.get(
            f"/api/applications/catalog/courses/?university={self.university.id}&student={self.student.id}",
        )
        self.assertEqual(catalog_res.status_code, 200)
        by_course = {item["course_id"]: item for item in catalog_res.data}
        self.assertEqual(by_course[intake_course.course_id]["intake"], "Spring 2027")
        self.assertTrue(by_course[intake_course.course_id]["already_applied"])
