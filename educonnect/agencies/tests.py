from http import HTTPStatus

from django.test import TestCase
from rest_framework.test import APIClient

from educonnect.students.models import Student
from educonnect.students.models import StudentAgencyLink
from educonnect.users.models import User

from .models import Agency
from .models import AgencyMember

TEST_ADMIN_PASSWORD = "Strong-admin-password-1!"  # noqa: S105
TEST_OWNER_PASSWORD = "Strong-owner-password-1!"  # noqa: S105
TEST_STUDENT_PASSWORD = "Strong-student-password-1!"  # noqa: S105
TEST_STAFF_PASSWORD = "Strong-staff-password-1!"  # noqa: S105
TEST_LEGACY_PASSWORD = "Strong-legacy-password-1!"  # noqa: S105


class AgencyAndMemberTests(TestCase):
    def setUp(self):
        self.admin = User.objects.create_user(
            email="admin@example.com",
            password=TEST_ADMIN_PASSWORD,
            role=User.Role.ADMIN,
            name="Admin User",
        )
        self.owner_user = User.objects.create_user(
            email="owner@example.com",
            password=TEST_OWNER_PASSWORD,
            role=User.Role.AGENT,
            name="Owner Agent",
        )
        self.agency = Agency.objects.create(
            name="Horizon Advisors",
            status=Agency.Status.ACTIVE,
        )
        self.owner_member = AgencyMember.objects.create(
            agency=self.agency,
            user=self.owner_user,
            role=AgencyMember.Role.OWNER,
            is_active=True,
        )
        self.student_user = User.objects.create_user(
            email="student@example.com",
            password=TEST_STUDENT_PASSWORD,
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
        assert create_res.status_code == HTTPStatus.CREATED, create_res.data
        member_id = create_res.data["id"]
        sub_agent = User.objects.get(email="counselor1@example.com")
        assert sub_agent.role == User.Role.AGENT

        # Sub-agent can log in and see agency role AGENT + linked students
        login_res = self.client.post(
            "/api/auth/login/",
            {
                "email": "counselor1@example.com",
                "password": "Strong-counselor-password-1!",
            },
            format="json",
        )
        assert login_res.status_code == HTTPStatus.OK
        login_payload = login_res.json()
        assert login_payload["user"]["agency_role"] == "AGENT"
        assert login_payload["user"]["agency_id"] == self.agency.id

        self.client.force_authenticate(sub_agent)
        assert (
            self.client.get(f"/api/students/{self.student.id}/").status_code
            == HTTPStatus.OK
        )
        # Sub-agent cannot manage agency members (403)
        assert (
            self.client.get("/api/agencies/members/").status_code
            == HTTPStatus.FORBIDDEN
        )

        # Owner cannot deactivate self or without >=5 char reason
        self.client.force_authenticate(self.owner_user)
        assert (
            self.client.patch(
                f"/api/agencies/members/{self.owner_member.id}/",
                {"is_active": False, "reason": "Self deactivate"},
                format="json",
            ).status_code
            == HTTPStatus.BAD_REQUEST
        )
        assert (
            self.client.patch(
                f"/api/agencies/members/{member_id}/",
                {"is_active": False, "reason": "no"},
                format="json",
            ).status_code
            == HTTPStatus.BAD_REQUEST
        )

        # Owner deactivates sub-agent with valid reason
        deact_res = self.client.patch(
            f"/api/agencies/members/{member_id}/",
            {"is_active": False, "reason": "Moved to another company"},
            format="json",
        )
        assert deact_res.status_code == HTTPStatus.OK
        sub_agent.refresh_from_db()
        assert not sub_agent.is_active

        # Deactivated sub-agent cannot access /api/students/ anymore
        self.client.force_authenticate(sub_agent)
        assert self.client.get("/api/students/").status_code == HTTPStatus.FORBIDDEN

        # StudentAgencyLink belongs to Agency, so Owner still accesses linked student
        self.client.force_authenticate(self.owner_user)
        assert (
            self.client.get(f"/api/students/{self.student.id}/").status_code
            == HTTPStatus.OK
        )
        assert StudentAgencyLink.objects.filter(
            student=self.student,
            agency=self.agency,
            status=StudentAgencyLink.Status.APPROVED,
        ).exists()

    def test_suspending_agency_blocks_all_member_logins_and_access(self):
        sub_user = User.objects.create_user(
            email="staff@example.com",
            password=TEST_STAFF_PASSWORD,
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
        assert susp_res.status_code == HTTPStatus.OK
        self.agency.refresh_from_db()
        assert self.agency.status == Agency.Status.SUSPENDED
        assert self.agency.suspension_reason == "Compliance review hold"

        # Sub-agent login and API access blocked when parent Agency is suspended
        staff_login = self.client.post(
            "/api/auth/login/",
            {"email": "staff@example.com", "password": "Strong-staff-password-1!"},
            format="json",
        )
        assert staff_login.status_code == HTTPStatus.FORBIDDEN
        self.client.force_authenticate(sub_user)
        assert self.client.get("/api/students/").status_code == HTTPStatus.FORBIDDEN

    def test_legacy_agent_user_without_membership_auto_backfills_and_logs_in(self):
        legacy_user = User.objects.create_user(
            email="legacy-agency@example.com",
            password=TEST_LEGACY_PASSWORD,
            role=User.Role.AGENT,
            name="Legacy Global Agency",
        )
        login_res = self.client.post(
            "/api/auth/login/",
            {
                "email": "legacy-agency@example.com",
                "password": "Strong-legacy-password-1!",
            },
            format="json",
        )
        assert login_res.status_code == HTTPStatus.OK
        payload = login_res.json()
        assert payload["user"]["agency_name"] == "Legacy Global Agency"
        assert payload["user"]["agency_role"] == "OWNER"
        assert AgencyMember.objects.filter(
            user=legacy_user,
            role=AgencyMember.Role.OWNER,
        ).exists()

    def test_student_connects_via_agency_invite_code_on_signup_and_dashboard(self):
        assert self.agency.invite_code.startswith("AGY")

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
        assert bad_signup.status_code == HTTPStatus.BAD_REQUEST
        assert "invite_code" in bad_signup.json()["errors"]

        # Valid invite code links immediately as APPROVED on signup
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
        assert good_signup.status_code == HTTPStatus.CREATED, good_signup.content
        signed_student = Student.objects.get(email_address="invite-student@example.com")
        assert StudentAgencyLink.objects.filter(
            student=signed_student,
            agency=self.agency,
            status=StudentAgencyLink.Status.APPROVED,
        ).exists()

        # Student can also redeem a code after signup via connect-by-code endpoint
        second_agency = Agency.objects.create(
            name="Second Advisors",
            status=Agency.Status.ACTIVE,
        )
        self.client.force_authenticate(self.student_user)
        redeem_res = self.client.post(
            "/api/agency-links/connect-by-code/",
            {"invite_code": second_agency.invite_code.lower()},
            format="json",
        )
        assert redeem_res.status_code == HTTPStatus.CREATED, redeem_res.data
        assert StudentAgencyLink.objects.filter(
            student=self.student,
            agency=second_agency,
            status=StudentAgencyLink.Status.APPROVED,
        ).exists()

        # Agency can immediately view the newly invited student
        self.client.force_authenticate(self.owner_user)
        assert (
            self.client.get(f"/api/students/{signed_student.id}/").status_code
            == HTTPStatus.OK
        )
