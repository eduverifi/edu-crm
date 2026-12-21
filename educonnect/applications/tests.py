import tempfile
from datetime import date

from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import TestCase, override_settings
from rest_framework.test import APIClient

from educonnect.agencies.models import Agency, AgencyMember
from educonnect.courses.models import Course
from educonnect.departments.models import Department
from educonnect.documents.models import Document
from educonnect.students.models import EducationRecord, Student, StudentAgencyLink, StudentIdentity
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

    def attach_doc(
        self,
        application,
        verification_status=Document.VerificationStatus.VERIFIED,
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
            verified_by=self.agent if verification_status != Document.VerificationStatus.PENDING else None,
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
                school_name="Test School" if edu_level == EducationRecord.EducationLevel.SECONDARY else "",
                institution_name="" if edu_level == EducationRecord.EducationLevel.SECONDARY else "Test University",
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
                verified_by=self.agent if verification_status != Document.VerificationStatus.PENDING else None,
            )
        return id_doc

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
        self.attach_doc(self.own_application, Document.VerificationStatus.PENDING)
        self.client.force_authenticate(self.agent)
        blocked_submit = self.client.patch(
            f"/api/applications/{self.own_application.id}/status/",
            {"new_status": "submitted"},
            format="json",
        )
        self.assertEqual(blocked_submit.status_code, 400)

        # Once verified, agency can request submission and student confirms via one-tap
        self.own_application.documents.update(
            verification_status=Document.VerificationStatus.VERIFIED,
        )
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
        for bad_status in ("under_review", "more_info", "waitlisted", "accepted", "rejected"):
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
                {"new_status": "waitlisted", "remarks": "Placed on waitlist pending seat review"},
                format="json",
            ).status_code,
            200,
        )
        self.course.refresh_from_db()
        self.assertEqual(self.course.seat_available, 25)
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
        self.assertEqual(create_res.status_code, 201)
        app_id = create_res.data["id"]
        self.assertEqual(create_res.data["course_qualification_level"], "Postgraduate")
        self.assertEqual(create_res.data["document_requirements"]["education"]["recommended_level"], "UNDERGRADUATE")
        self.assertFalse(create_res.data["document_requirements"]["identity"]["attached"])
        self.assertFalse(create_res.data["document_requirements"]["education"]["attached"])

        # Attach only SECONDARY education -> fails both missing Identity & PG Education mismatch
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
            document_file=SimpleUploadedFile("hs.pdf", b"%PDF-1.4 hs", content_type="application/pdf"),
            verification_status=Document.VerificationStatus.VERIFIED,
            verified_by=self.agent,
        )
        no_id_submit = self.client.patch(
            f"/api/applications/{app_id}/status/",
            {"new_status": "submitted"},
            format="json",
        )
        self.assertEqual(no_id_submit.status_code, 400)

        # Attach verified IDENTITY, still only SECONDARY education -> blocked for Postgraduate course
        Document.objects.create(
            student=self.student,
            application_id=app_id,
            document_category=Document.DocumentCategory.IDENTITY,
            document_name="Passport Scan",
            document_file=SimpleUploadedFile("id.pdf", b"%PDF-1.4 id", content_type="application/pdf"),
            verification_status=Document.VerificationStatus.VERIFIED,
            verified_by=self.agent,
        )
        wrong_edu_submit = self.client.patch(
            f"/api/applications/{app_id}/status/",
            {"new_status": "submitted"},
            format="json",
        )
        self.assertEqual(wrong_edu_submit.status_code, 400)
        self.assertIn("Undergraduate", str(wrong_edu_submit.data))
        sec_doc.delete()

        # Student uploads & attaches UNDERGRADUATE education directly via upload-with-details
        import json as _json

        self.client.force_authenticate(self.student.user)
        ug_upload = self.client.post(
            "/api/documents/upload-with-details/",
            {
                "student": self.student.id,
                "application": app_id,
                "document_category": "EDUCATION",
                "document_name": "BSc Transcript",
                "document_file": SimpleUploadedFile("bsc.pdf", b"%PDF-1.4 bsc", content_type="application/pdf"),
                "details": _json.dumps(
                    {
                        "education_level": "UNDERGRADUATE",
                        "institution_name": "City University",
                        "qualification_name": "BSc CS",
                    },
                ),
            },
            format="multipart",
        )
        self.assertEqual(ug_upload.status_code, 201, ug_upload.data)
        ug_doc_id = ug_upload.data["id"]

        self.client.force_authenticate(self.agent)

        # Unverified UNDERGRADUATE document still blocks submission
        unverified_submit = self.client.patch(
            f"/api/applications/{app_id}/status/",
            {"new_status": "submitted"},
            format="json",
        )
        self.assertEqual(unverified_submit.status_code, 400)

        # Verify UNDERGRADUATE document -> submission succeeds!
        verify_res = self.client.patch(
            f"/api/documents/{ug_doc_id}/verification/",
            {"verification_status": "VERIFIED"},
            format="json",
        )
        self.assertEqual(verify_res.status_code, 200)

        ok_submit = self.client.patch(
            f"/api/applications/{app_id}/status/",
            {"new_status": "submitted"},
            format="json",
        )
        self.assertEqual(ok_submit.status_code, 200, ok_submit.data)
        self.assertEqual(ok_submit.data["application_status"], "submitted")

    def test_existing_documents_and_education_records_reuse_across_multiple_applications(self):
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

        # Create one verified Identity doc + one Secondary Education record & verified doc
        shared_id_doc = Document.objects.create(
            student=self.student,
            document_category=Document.DocumentCategory.IDENTITY,
            document_name="Shared Passport",
            document_file=SimpleUploadedFile("shared_id.pdf", b"%PDF-1.4 id", content_type="application/pdf"),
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
            document_file=SimpleUploadedFile("shared_12th.pdf", b"%PDF-1.4 edu", content_type="application/pdf"),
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
                    {"document_id": shared_id_doc.id, "requirement_key": "identity_proof"},
                    {
                        "document_id": shared_edu_doc.id,
                        "requirement_key": "twelfth_certificate",
                        "education_record_id": shared_edu_rec.id,
                    },
                ],
            },
            format="json",
        )
        self.assertEqual(app1_res.status_code, 201, app1_res.data)
        app1_id = app1_res.data["id"]
        self.assertEqual(app1_res.data["selected_education_records"], [shared_edu_rec.id])
        self.assertTrue(app1_res.data["document_requirements"]["ready_to_submit"])

        # Create App 2 referencing the EXACT SAME repository documents without detaching from App 1
        app2_res = self.client.post(
            "/api/applications/",
            {
                "student": self.student.id,
                "university": self.university.id,
                "course": third_course.course_id,
                "selected_education_ids": [shared_edu_rec.id],
                "attachment_items": [
                    {"document_id": shared_id_doc.id, "requirement_key": "identity_proof"},
                    {
                        "document_id": shared_edu_doc.id,
                        "requirement_key": "twelfth_certificate",
                        "education_record_id": shared_edu_rec.id,
                    },
                ],
            },
            format="json",
        )
        self.assertEqual(app2_res.status_code, 201, app2_res.data)
        app2_id = app2_res.data["id"]

        # Verify BOTH applications can be submitted independently using the same non-duplicated documents
        self.assertEqual(
            self.client.patch(f"/api/applications/{app1_id}/status/", {"new_status": "submitted"}, format="json").status_code,
            200,
        )
        self.assertEqual(
            self.client.patch(f"/api/applications/{app2_id}/status/", {"new_status": "submitted"}, format="json").status_code,
            200,
        )

        # Verify both applications still list both attached documents
        app1_docs = self.client.get(f"/api/documents/?application={app1_id}")
        app2_docs = self.client.get(f"/api/documents/?application={app2_id}")
        self.assertEqual(len(app1_docs.data["results"] if "results" in app1_docs.data else app1_docs.data), 2)
        self.assertEqual(len(app2_docs.data["results"] if "results" in app2_docs.data else app2_docs.data), 2)

    def test_upload_education_with_board_registration_and_sync_attachment_removal(self):
        import json as _json

        Document.objects.create(
            student=self.student,
            document_category=Document.DocumentCategory.IDENTITY,
            document_name="Aadhaar Card",
            document_file=SimpleUploadedFile("aadhaar.pdf", b"%PDF-1.4 aadhaar", content_type="application/pdf"),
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
                "document_file": SimpleUploadedFile("hs.pdf", b"%PDF-1.4 hs", content_type="application/pdf"),
                "details": _json.dumps(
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
        self.assertEqual(hs_upload.status_code, 201, hs_upload.data)
        edu_rec = EducationRecord.objects.get(pk=hs_upload.data["education_record"])
        self.assertEqual(edu_rec.school_name, "St. Mary's Higher Secondary School")
        self.assertEqual(edu_rec.board_university, "Kerala State Board")
        self.assertEqual(edu_rec.registration_number, "HS123456")

        support_doc = Document.objects.create(
            student=self.student,
            document_category=Document.DocumentCategory.SUPPORTING,
            document_name="Transfer Certificate",
            document_file=SimpleUploadedFile("tc.pdf", b"%PDF-1.4 tc", content_type="application/pdf"),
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
                    {"document_id": support_doc.id, "requirement_key": "transfer_certificate"},
                ],
            },
            format="json",
        )
        self.assertEqual(draft_res.status_code, 201, draft_res.data)
        draft_id = draft_res.data["id"]
        self.assertEqual(len(draft_res.data["attachments"]), 2)

        # Removing supporting doc from attachment_items on PATCH removes the ApplicationDocument row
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
        self.assertEqual(patch_res.status_code, 200, patch_res.data)
        self.assertEqual(len(patch_res.data["attachments"]), 1)
        self.assertEqual(patch_res.data["attachments"][0]["document"], hs_upload.data["id"])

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
            document_file=SimpleUploadedFile("aadhaar.pdf", b"%PDF-1.4 id", content_type="application/pdf"),
            verification_status=Document.VerificationStatus.VERIFIED,
            verified_by=self.agent,
        )

        self.client.force_authenticate(self.agent)

        # Unfiltered call detects student's highest current_education_level (UNDERGRADUATE)
        opts_res = self.client.get(f"/api/applications/form-options/?student={self.student.id}")
        self.assertEqual(opts_res.status_code, 200, opts_res.data)
        self.assertEqual(opts_res.data["current_education_level"], "UNDERGRADUATE")
        self.assertEqual([r["id"] for r in opts_res.data["education_qualifications"]], [ug_rec.id])
        self.assertTrue(len(opts_res.data["identity_document_types"]) >= 5)
        self.assertEqual(len(opts_res.data["supporting_document_types"]), 4)

        # Dependent filtering by SSLC returns only SSLC record
        sslc_opts = self.client.get(
            f"/api/applications/form-options/?student={self.student.id}&education_level=SSLC",
        )
        self.assertEqual(sslc_opts.status_code, 200)
        self.assertEqual([r["id"] for r in sslc_opts.data["education_qualifications"]], [sslc_rec.id])
        self.assertIn("Town High School", sslc_opts.data["dependent_options"]["institutions"])

        # Cross-student EducationRecord ID is rejected
        bad_app = self.client.post(
            "/api/applications/",
            {
                "student": self.student.id,
                "university": self.university.id,
                "course": self.course.course_id,
                "selected_education_ids": [other_student_rec.id],
                "attachment_items": [{"document_id": verified_id.id, "requirement_key": "identity_proof"}],
            },
            format="json",
        )
        self.assertEqual(bad_app.status_code, 400)
        self.assertIn("selected_education_ids", bad_app.data)

        # Valid database-driven education selection without an Education PDF submits cleanly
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
                "attachment_items": [{"document_id": verified_id.id, "requirement_key": "identity_proof"}],
            },
            format="json",
        )
        self.assertEqual(ok_app.status_code, 201, ok_app.data)
        self.assertTrue(ok_app.data["document_requirements"]["ready_to_submit"])
        submit_res = self.client.patch(
            f"/api/applications/{ok_app.data['id']}/status/",
            {"new_status": "submitted"},
            format="json",
        )
        self.assertEqual(submit_res.status_code, 200, submit_res.data)
        self.assertEqual(submit_res.data["application_status"], "submitted")
