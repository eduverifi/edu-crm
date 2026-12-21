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

        # Now agency can view linked student's profile & records (read-only),
        # while editing student details is restricted to the student.
        self.client.force_authenticate(self.agency)
        self.assertEqual(self.client.get(f"/api/students/{self.student.id}/").status_code, 200)
        self.assertEqual(
            self.client.patch(
                f"/api/students/{self.student.id}/",
                {"city": "Kochi"},
                format="json",
            ).status_code,
            403,
        )
        self.assertEqual(
            self.client.put(
                f"/api/students/{self.student.id}/",
                self._valid_full_profile_payload(),
                format="json",
            ).status_code,
            403,
        )
        self.assertEqual(
            self.client.post(
                "/api/english-tests/",
                {"student": self.student.id, "english_test_type": "IELTS", "overall_score": "7.5"},
                format="json",
            ).status_code,
            403,
        )
        self.assertEqual(
            self.client.post(
                "/api/education/",
                {"student": self.student.id, "education_level": "UNDERGRADUATE", "qualification_name": "BSc"},
                format="json",
            ).status_code,
            403,
        )
        self.assertEqual(
            self.client.post(
                "/api/identities/",
                {"student": self.student.id, "document_type": "PASSPORT", "document_number": "P123"},
                format="json",
            ).status_code,
            403,
        )

        # Student themselves can edit their own profile and related records
        self.client.force_authenticate(self.user)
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

    def _valid_full_profile_payload(self):
        return {
            "title": "Mr",
            "first_name": "Aarav",
            "middle_name": "",
            "last_name": "Menon",
            "date_of_birth": "2002-05-14",
            "gender": "Male",
            "nationality": "",
            "country_of_birth": "India",
            "place_of_birth": "Kochi",
            "email_address": "aarav.menon@example.com",
            "mobile_number": "+91 98765 43210",
            "telephone_number": "",
            "preferred_contact_method": "EMAIL",
            "correspondence_address": "12 MG Road",
            "city": "Kochi",
            "state": "Kerala",
            "postcode": "682001",
            "country": "India",
            "permanent_home_address": "",
            "emergency_contact_name": "",
            "emergency_contact_relationship": "",
            "emergency_contact_phone_number": "",
            "applicant_type": "DOMESTIC",
            "citizenship_status": "Citizen",
            "country_of_citizenship": "India",
            "country_of_current_residence": "India",
            "current_visa_type": "",
            "visa_grant_number": "",
            "visa_expiry_date": None,
            "has_taken_english_test": None,
        }

    def test_full_profile_edit_requires_mandatory_fields_and_formats(self):
        self.client.force_authenticate(self.user)
        empty_res = self.client.put(
            f"/api/students/{self.student.id}/",
            {"first_name": "OnlyFirst", "email_address": ""},
            format="json",
        )
        self.assertEqual(empty_res.status_code, 400)
        for required_field in (
            "last_name",
            "date_of_birth",
            "gender",
            "country_of_birth",
            "email_address",
            "mobile_number",
            "correspondence_address",
            "city",
            "country",
            "applicant_type",
            "citizenship_status",
            "country_of_citizenship",
            "country_of_current_residence",
        ):
            self.assertIn(required_field, empty_res.data)

        bad_format_payload = self._valid_full_profile_payload()
        bad_format_payload["date_of_birth"] = "2099-01-01"
        bad_format_payload["mobile_number"] = "123"
        bad_res = self.client.put(
            f"/api/students/{self.student.id}/",
            bad_format_payload,
            format="json",
        )
        self.assertEqual(bad_res.status_code, 400)
        self.assertIn("date_of_birth", bad_res.data)
        self.assertIn("mobile_number", bad_res.data)

    def test_full_profile_conditional_fields_and_edit_validation(self):
        self.client.force_authenticate(self.user)

        # Partial emergency contact triggers conditional required errors
        partial_emergency = self._valid_full_profile_payload()
        partial_emergency["emergency_contact_name"] = "Meera Menon"
        em_res = self.client.put(
            f"/api/students/{self.student.id}/",
            partial_emergency,
            format="json",
        )
        self.assertEqual(em_res.status_code, 400)
        self.assertIn("emergency_contact_relationship", em_res.data)
        self.assertIn("emergency_contact_phone_number", em_res.data)

        # International + Temporary Visa Holder requires has_taken_english_test & visa fields
        intl_missing = self._valid_full_profile_payload()
        intl_missing["applicant_type"] = "INTERNATIONAL"
        intl_missing["citizenship_status"] = "Temporary Visa Holder"
        intl_res = self.client.put(
            f"/api/students/{self.student.id}/",
            intl_missing,
            format="json",
        )
        self.assertEqual(intl_res.status_code, 400)
        self.assertIn("has_taken_english_test", intl_res.data)
        self.assertIn("current_visa_type", intl_res.data)
        self.assertIn("visa_expiry_date", intl_res.data)

        # Valid PUT edit succeeds and marks profile checklist complete
        valid_payload = self._valid_full_profile_payload()
        create_res = self.client.put(
            f"/api/students/{self.student.id}/",
            valid_payload,
            format="json",
        )
        self.assertEqual(create_res.status_code, 200)
        self.assertTrue(create_res.data["profile_checklist"]["profile"])
        student_id = create_res.data["id"]

        # Full PUT edit rejecting cleared mandatory field
        invalid_put = {**valid_payload, "city": ""}
        put_fail = self.client.put(f"/api/students/{student_id}/", invalid_put, format="json")
        self.assertEqual(put_fail.status_code, 400)
        self.assertIn("city", put_fail.data)

        # Valid full PUT edit succeeds with conditional international + visa details
        valid_put = {
            **valid_payload,
            "applicant_type": "INTERNATIONAL",
            "citizenship_status": "Temporary Visa Holder",
            "current_visa_type": "Student Visa (Subclass 500)",
            "visa_expiry_date": "2028-03-01",
            "has_taken_english_test": True,
            "emergency_contact_name": "Meera Menon",
            "emergency_contact_relationship": "Mother",
            "emergency_contact_phone_number": "+91 98765 00001",
        }
        put_ok = self.client.put(f"/api/students/{student_id}/", valid_put, format="json")
        self.assertEqual(put_ok.status_code, 200)
        self.assertTrue(put_ok.data["profile_checklist"]["profile"])

    def test_student_me_includes_agency_details_and_workflow_checklist(self):
        agency = Agency.objects.create(
            name="Global Scholars Advisory",
            contact_email="counselor@globalscholars.example",
            country="Australia",
            city="Melbourne",
        )
        StudentAgencyLink.objects.create(
            student=self.student,
            agency=agency,
            status=StudentAgencyLink.Status.APPROVED,
        )
        self.client.force_authenticate(self.user)
        me_res = self.client.get("/api/students/my-profile/")
        self.assertEqual(me_res.status_code, 200)
        self.assertEqual(len(me_res.data["linked_agencies"]), 1)
        linked = me_res.data["linked_agencies"][0]
        self.assertEqual(linked["agency_name"], "Global Scholars Advisory")
        self.assertEqual(linked["agency_email"], "counselor@globalscholars.example")
        self.assertEqual(linked["agency_country"], "Australia")
        self.assertEqual(linked["agency_city"], "Melbourne")
        self.assertTrue(linked["agency_invite_code"].startswith("AGY"))
        self.assertEqual(linked["agency_status"], Agency.Status.ACTIVE)
        self.assertIn("identity_document", me_res.data["profile_checklist"])
        self.assertIn("education_document", me_res.data["profile_checklist"])
