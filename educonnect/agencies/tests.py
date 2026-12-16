from django.test import TestCase
from rest_framework.test import APIClient

from educonnect.students.models import Student, StudentAgencyLink
from educonnect.users.models import User

from .models import Agency, AgencyMember


class AgencyAndMemberTests(TestCase):
    def setUp(self):
        self.admin = User.objects.create_user(
            email="admin@example.com",
            password="Strong-admin-password-1!",
            role=User.Role.ADMIN,
            name="Admin User",
        )
        self.owner_user = User.objects.create_user(
            email="owner@example.com",
            password="Strong-owner-password-1!",
            role=User.Role.AGENT,
            name="Owner Agent",
        )
        self.agency = Agency.objects.create(name="Horizon Advisors", status=Agency.Status.ACTIVE)
        self.owner_member = AgencyMember.objects.create(
            agency=self.agency,
            user=self.owner_user,
            role=AgencyMember.Role.OWNER,
            is_active=True,
        )
        self.student_user = User.objects.create_user(
            email="student@example.com",
            password="Strong-student-password-1!",
            role=User.Role.STUDENT,
            name="Student One",
        )
        self.student = Student.objects.create(
            user=self.student_user,
            first_name="Student",
            last_name="One",
            email_address="student@example.com",
        )
        self.link = StudentAgencyLink.objects.create(
            student=self.student,
            agency=self.agency,
            status=StudentAgencyLink.Status.APPROVED,
        )
        self.client = APIClient()

    def test_owner_adds_and_deactivates_sub_agent_without_orphaning_students(self):
        # Owner creates sub-agent via /api/agencies/members/
        self.client.force_authenticate(self.owner_user)
        create_res = self.client.post(
            "/api/agencies/members/",
            {
                "user_name": "Counselor One",
                "user_email": "counselor1@example.com",
                "user_password": "Strong-counselor-password-1!",
            },
            format="json",
        )
        self.assertEqual(create_res.status_code, 201, create_res.data)
        member_id = create_res.data["id"]
        sub_agent = User.objects.get(email="counselor1@example.com")
        self.assertEqual(sub_agent.role, User.Role.AGENT)

        # Sub-agent can log in and see agency role AGENT + linked students
        login_res = self.client.post(
            "/api/auth/login/",
            {"email": "counselor1@example.com", "password": "Strong-counselor-password-1!"},
            format="json",
        )
        self.assertEqual(login_res.status_code, 200)
        login_payload = login_res.json()
        self.assertEqual(login_payload["user"]["agency_role"], "AGENT")
        self.assertEqual(login_payload["user"]["agency_id"], self.agency.id)

        self.client.force_authenticate(sub_agent)
        self.assertEqual(self.client.get(f"/api/students/{self.student.id}/").status_code, 200)
        # Sub-agent cannot manage agency members (403)
        self.assertEqual(self.client.get("/api/agencies/members/").status_code, 403)

        # Owner cannot deactivate self or without >=5 char reason
        self.client.force_authenticate(self.owner_user)
        self.assertEqual(
            self.client.patch(
                f"/api/agencies/members/{self.owner_member.id}/",
                {"is_active": False, "reason": "Self deactivate"},
                format="json",
            ).status_code,
            400,
        )
        self.assertEqual(
            self.client.patch(
                f"/api/agencies/members/{member_id}/",
                {"is_active": False, "reason": "no"},
                format="json",
            ).status_code,
            400,
        )

        # Owner deactivates sub-agent with valid reason
        deact_res = self.client.patch(
            f"/api/agencies/members/{member_id}/",
            {"is_active": False, "reason": "Moved to another company"},
            format="json",
        )
        self.assertEqual(deact_res.status_code, 200)
        sub_agent.refresh_from_db()
        self.assertFalse(sub_agent.is_active)

        # Deactivated sub-agent cannot access /api/students/ anymore
        self.client.force_authenticate(sub_agent)
        self.assertEqual(self.client.get("/api/students/").status_code, 403)

        # StudentAgencyLink belongs to Agency, so Owner still accesses linked student (no orphaned students)
        self.client.force_authenticate(self.owner_user)
        self.assertEqual(self.client.get(f"/api/students/{self.student.id}/").status_code, 200)
        self.assertTrue(
            StudentAgencyLink.objects.filter(
                student=self.student,
                agency=self.agency,
                status=StudentAgencyLink.Status.APPROVED,
            ).exists(),
        )

    def test_suspending_agency_blocks_all_member_logins_and_access(self):
        sub_user = User.objects.create_user(
            email="staff@example.com",
            password="Strong-staff-password-1!",
            role=User.Role.AGENT,
            name="Staff Agent",
        )
        AgencyMember.objects.create(
            agency=self.agency,
            user=sub_user,
            role=AgencyMember.Role.AGENT,
            is_active=True,
        )

        self.client.force_authenticate(self.admin)
        susp_res = self.client.patch(
            f"/api/admin/agents/{self.owner_user.id}/",
            {"is_active": False, "reason": "Compliance review hold"},
            format="json",
        )
        self.assertEqual(susp_res.status_code, 200)
        self.agency.refresh_from_db()
        self.assertEqual(self.agency.status, Agency.Status.SUSPENDED)
        self.assertEqual(self.agency.suspension_reason, "Compliance review hold")

        # Sub-agent login and API access blocked when parent Agency is suspended
        staff_login = self.client.post(
            "/api/auth/login/",
            {"email": "staff@example.com", "password": "Strong-staff-password-1!"},
            format="json",
        )
        self.assertEqual(staff_login.status_code, 403)
        self.client.force_authenticate(sub_user)
        self.assertEqual(self.client.get("/api/students/").status_code, 403)

    def test_legacy_agent_user_without_membership_auto_backfills_and_logs_in(self):
        legacy_user = User.objects.create_user(
            email="legacy-agency@example.com",
            password="Strong-legacy-password-1!",
            role=User.Role.AGENT,
            name="Legacy Global Agency",
        )
        login_res = self.client.post(
            "/api/auth/login/",
            {"email": "legacy-agency@example.com", "password": "Strong-legacy-password-1!"},
            format="json",
        )
        self.assertEqual(login_res.status_code, 200)
        payload = login_res.json()
        self.assertEqual(payload["user"]["agency_name"], "Legacy Global Agency")
        self.assertEqual(payload["user"]["agency_role"], "OWNER")
        self.assertTrue(AgencyMember.objects.filter(user=legacy_user, role=AgencyMember.Role.OWNER).exists())

    def test_student_connects_via_agency_invite_code_on_signup_and_dashboard(self):
        self.assertTrue(self.agency.invite_code.startswith("AGY"))

        # Invalid invite code rejected on signup
        bad_signup = self.client.post(
            "/api/auth/signup/",
            {
                "first_name": "Bad",
                "last_name": "Code",
                "email": "badcode@example.com",
                "invite_code": "WRONG99",
                "password1": "Strong-signup-password-1!",
                "password2": "Strong-signup-password-1!",
            },
            format="json",
        )
        self.assertEqual(bad_signup.status_code, 400)
        self.assertIn("invite_code", bad_signup.json()["errors"])

        # Valid invite code (with whitespace & lowercase) links immediately as APPROVED on signup
        good_signup = self.client.post(
            "/api/auth/signup/",
            {
                "first_name": "Invite",
                "last_name": "Student",
                "email": "invite-student@example.com",
                "invite_code": f" {self.agency.invite_code.lower()} ",
                "password1": "Strong-signup-password-1!",
                "password2": "Strong-signup-password-1!",
            },
            format="json",
        )
        self.assertEqual(good_signup.status_code, 201, good_signup.content)
        signed_student = Student.objects.get(email_address="invite-student@example.com")
        self.assertTrue(
            StudentAgencyLink.objects.filter(
                student=signed_student,
                agency=self.agency,
                status=StudentAgencyLink.Status.APPROVED,
            ).exists(),
        )

        # Student can also redeem a code after signup via /api/agency-links/connect-by-code/
        second_agency = Agency.objects.create(name="Second Advisors", status=Agency.Status.ACTIVE)
        self.client.force_authenticate(self.student_user)
        redeem_res = self.client.post(
            "/api/agency-links/connect-by-code/",
            {"invite_code": second_agency.invite_code.lower()},
            format="json",
        )
        self.assertEqual(redeem_res.status_code, 201, redeem_res.data)
        self.assertTrue(
            StudentAgencyLink.objects.filter(
                student=self.student,
                agency=second_agency,
                status=StudentAgencyLink.Status.APPROVED,
            ).exists(),
        )

        # Agency can immediately view the newly invited student
        self.client.force_authenticate(self.owner_user)
        self.assertEqual(self.client.get(f"/api/students/{signed_student.id}/").status_code, 200)
