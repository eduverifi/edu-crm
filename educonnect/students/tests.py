from django.test import TestCase
from rest_framework.test import APIClient

from educonnect.agencies.models import Agency, AgencyMember
from educonnect.users.models import User

from .models import (
    EducationRecord,
    EnglishTest,
    Student,
    StudentAgencyLink,
    StudentIdentity,
    WorkExperience,
)


class StudentModelTests(TestCase):
    def setUp(self):
        self.student = Student.objects.create(
            first_name="Test",
            last_name="Student",
            email_address="test@example.com",
        )

    def test_student_creation(self):
        self.assertEqual(self.student.first_name, "Test")
        self.assertEqual(self.student.email_address, "test@example.com")

    def test_student_string_representation(self):
        self.assertEqual(str(self.student), "Test Student")

    def test_identity_creation(self):
        identity = StudentIdentity.objects.create(
            student=self.student,
            document_type="Passport",
            issuing_country="India",
            document_number="TEST123",
        )
        self.assertEqual(identity.student, self.student)

    def test_english_test_creation(self):
        test = EnglishTest.objects.create(
            student=self.student,
            english_test_type="IELTS",
        )
        self.assertEqual(test.english_test_type, "IELTS")

    def test_education_record_creation(self):
        education = EducationRecord.objects.create(
            student=self.student,
            education_level=EducationRecord.EducationLevel.SECONDARY,
            qualification_name="High School",
        )
        self.assertEqual(education.student, self.student)

    def test_work_experience_creation(self):
        experience = WorkExperience.objects.create(
            student=self.student,
            employer_company_name="ABC Company",
            job_title="Developer",
        )
        self.assertEqual(experience.job_title, "Developer")


class StudentAPIPermissionTests(TestCase):
    def setUp(self):
        self.user = User.objects.create_user(
            email="student@example.com",
            password="test-password",
            role=User.Role.STUDENT,
        )
        self.student = Student.objects.create(
            user=self.user,
            first_name="Test",
            email_address="student@example.com",
        )
        self.other_user = User.objects.create_user(
            email="other-student@example.com",
            password="test-password",
            role=User.Role.STUDENT,
        )
        self.other_student = Student.objects.create(
            user=self.other_user,
            first_name="Other",
            email_address="other-student@example.com",
        )
        self.agency = User.objects.create_user(
            email="agency@example.com",
            password="test-password",
            role=User.Role.AGENT,
            name="Advisory Agency",
        )
        self.agency_org = Agency.objects.create(
            name="Advisory Agency",
            contact_email="agency@example.com",
            country="India",
            city="Kochi",
            status=Agency.Status.ACTIVE,
        )
        AgencyMember.objects.create(
            agency=self.agency_org,
            user=self.agency,
            role=AgencyMember.Role.OWNER,
            is_active=True,
        )
        self.admin = User.objects.create_user(
            email="admin@example.com",
            password="test-password",
            role=User.Role.ADMIN,
            name="Platform Admin",
        )
        self.client = APIClient()
        self.client.force_authenticate(self.user)

    def test_student_can_only_list_and_edit_own_profile(self):
        response = self.client.get("/api/students/")
        self.assertEqual(response.status_code, 200)
        self.assertEqual([profile["id"] for profile in response.data], [self.student.id])

        patch_own = self.client.patch(
            f"/api/students/{self.student.id}/",
            {"first_name": "Updated"},
            format="json",
        )
        self.assertEqual(patch_own.status_code, 200)
        self.student.refresh_from_db()
        self.assertEqual(self.student.first_name, "Updated")

        patch_other = self.client.patch(
            f"/api/students/{self.other_student.id}/",
            {"first_name": "Hacked"},
            format="json",
        )
        self.assertEqual(patch_other.status_code, 404)

    def test_student_cannot_create_second_profile(self):
        response = self.client.post(
            "/api/students/",
            {"first_name": "Another"},
            format="json",
        )
        self.assertEqual(response.status_code, 403)

    def test_unique_email_and_unique_identity_type_country_number(self):
        create_res = self.client.post(
            "/api/identities/",
            {
                "document_type": "Passport",
                "issuing_country": "India",
                "document_number": "P-998877",
                "is_primary_identity_document": True,
            },
            format="json",
        )
        self.assertEqual(create_res.status_code, 201)

        # Case-insensitive duplicate blocked for same (type, country, number)
        self.client.force_authenticate(self.other_user)
        dup_res = self.client.post(
            "/api/identities/",
            {
                "document_type": "passport",
                "issuing_country": "india",
                "document_number": "p-998877",
            },
            format="json",
        )
        self.assertEqual(dup_res.status_code, 400)
        self.assertIn("document_number", dup_res.data)

        # Duplicate email blocked
        dup_email = self.client.patch(
            f"/api/students/{self.other_student.id}/",
            {"email_address": "STUDENT@EXAMPLE.COM"},
            format="json",
        )
        self.assertEqual(dup_email.status_code, 400)
        self.assertIn("email_address", dup_email.data)

    def test_agency_onboard_or_link_request_approval_and_revoke_flow(self):
        # Agency creates brand-new student -> auto-approved link
        self.client.force_authenticate(self.agency)
        new_res = self.client.post(
            "/api/students/onboard-or-link/",
            {
                "first_name": "Walkin",
                "last_name": "Applicant",
                "email_address": "walkin@example.com",
                "document_type": "PASSPORT",
                "issuing_country": "Nepal",
                "document_number": "NP12345",
            },
            format="json",
        )
        self.assertEqual(new_res.status_code, 201)
        self.assertEqual(new_res.data["action"], "created_and_linked")
        walkin_id = new_res.data["student"]["id"]
        self.assertEqual(self.client.get(f"/api/students/{walkin_id}/").status_code, 200)

        # Agency tries to add an existing student -> sends PENDING link request instead of duplicating
        req_res = self.client.post(
            "/api/students/onboard-or-link/",
            {"email_address": "student@example.com"},
            format="json",
        )
        self.assertEqual(req_res.status_code, 201)
        self.assertEqual(req_res.data["action"], "link_requested")
        link_id = req_res.data["link"]["id"]
        self.assertEqual(req_res.data["link"]["status"], StudentAgencyLink.Status.PENDING)

        # PENDING link does NOT grant access yet
        self.assertEqual(self.client.get(f"/api/students/{self.student.id}/").status_code, 404)

        # Student approves link request (without shortcut consent by default)
        self.client.force_authenticate(self.user)
        agencies_res = self.client.get("/api/students/available-agencies/")
        self.assertEqual(agencies_res.status_code, 200)
        self.assertEqual([a["id"] for a in agencies_res.data], [self.agency_org.id])

        approve_res = self.client.post(
            f"/api/agency-links/{link_id}/respond/",
            {"action": "approve"},
            format="json",
        )
        self.assertEqual(approve_res.status_code, 200)
        self.assertEqual(approve_res.data["status"], StudentAgencyLink.Status.APPROVED)
        self.assertFalse(approve_res.data["allow_submit_on_behalf"])

        toggle_res = self.client.patch(
            f"/api/agency-links/{link_id}/",
            {"allow_submit_on_behalf": True},
            format="json",
        )
        self.assertEqual(toggle_res.status_code, 200)
        self.assertTrue(toggle_res.data["allow_submit_on_behalf"])

        # Identity normalization links by stripped uppercase passport/ID
        StudentIdentity.objects.create(
            student=self.other_student,
            document_type="Passport",
            issuing_country="India",
            document_number=" ab 99-00 ",
            is_primary_identity_document=True,
        )
        self.assertEqual(self.other_student.identity_documents.first().document_number, "AB99-00")
        self.client.force_authenticate(self.agency)
        norm_req = self.client.post(
            "/api/students/onboard-or-link/",
            {"document_number": "ab99-00"},
            format="json",
        )
        self.assertEqual(norm_req.status_code, 201)
        self.assertEqual(norm_req.data["action"], "link_requested")
        self.assertEqual(norm_req.data["link"]["student"], self.other_student.id)
        self.assertEqual(norm_req.data["link"]["agency"], self.agency_org.id)

        # Now agency can view and edit linked student's profile & records
        self.client.force_authenticate(self.agency)
        self.assertEqual(self.client.get(f"/api/students/{self.student.id}/").status_code, 200)
        self.assertEqual(
            self.client.patch(
                f"/api/students/{self.student.id}/",
                {"city": "Kochi"},
                format="json",
            ).status_code,
            200,
        )
        self.assertEqual(
            self.client.post(
                "/api/english-tests/",
                {"student": self.student.id, "english_test_type": "IELTS", "overall_score": "7.5"},
                format="json",
            ).status_code,
            201,
        )

        # Student revokes link -> agency loses access immediately
        self.client.force_authenticate(self.user)
        revoke_res = self.client.post(
            f"/api/agency-links/{link_id}/respond/",
            {"action": "revoke"},
            format="json",
        )
        self.assertEqual(revoke_res.status_code, 200)
        self.assertEqual(revoke_res.data["status"], StudentAgencyLink.Status.REVOKED)

        self.client.force_authenticate(self.agency)
        self.assertEqual(self.client.get(f"/api/students/{self.student.id}/").status_code, 404)

    def test_admin_cannot_access_student_endpoints(self):
        self.client.force_authenticate(self.admin)
        for endpoint in (
            "/api/students/",
            "/api/identities/",
            "/api/english-tests/",
            "/api/education/",
            "/api/work-experience/",
        ):
            self.assertEqual(self.client.get(endpoint).status_code, 403)
