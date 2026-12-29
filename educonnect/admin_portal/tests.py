from http import HTTPStatus

from django.test import TestCase
from rest_framework.test import APIClient

from educonnect.agencies.models import Agency
from educonnect.agencies.models import AgencyMember
from educonnect.universities.models import University
from educonnect.users.models import User

TEST_ADMIN_PASSWORD = "Strong-admin-password-1!"  # noqa: S105
TEST_AGENT_PASSWORD = "Strong-agent-password-1!"  # noqa: S105
EXPECTED_ADMIN_COUNTS = 2


class AdminPortalAPITests(TestCase):
    def setUp(self):
        self.admin = User.objects.create_user(
            email="admin@example.com",
            password=TEST_ADMIN_PASSWORD,
            role=User.Role.ADMIN,
            name="Platform Admin",
        )
        self.agent = User.objects.create_user(
            email="agent@example.com",
            password=TEST_AGENT_PASSWORD,
            role=User.Role.AGENT,
            name="Agent One",
        )
        self.agency = Agency.objects.create(
            name="Agency One",
            status=Agency.Status.ACTIVE,
        )
        AgencyMember.objects.create(
            agency=self.agency,
            user=self.agent,
            role=AgencyMember.Role.OWNER,
            is_active=True,
        )
        self.client = APIClient()

    def test_non_admin_cannot_access_admin_endpoints(self):
        self.client.force_authenticate(self.agent)
        for endpoint in (
            "/api/admin/summary/",
            "/api/admin/universities/",
            "/api/admin/agents/",
        ):
            res = self.client.get(endpoint)
            assert res.status_code == HTTPStatus.FORBIDDEN

    def test_admin_university_lifecycle_and_delete_disabled(self):
        self.client.force_authenticate(self.admin)
        create_res = self.client.post(
            "/api/admin/universities/",
            {
                "name": "Green Valley University",
                "user_name": "Uni Admin",
                "user_email": "uni@greenvalley.edu",
                "user_password": "Strong-uni-password-1!",
                "country": "India",
                "city": "Kochi",
                "status": "ACTIVE",
            },
            format="json",
        )
        assert create_res.status_code == HTTPStatus.CREATED
        uni_id = create_res.data["id"]

        bad_suspend = self.client.post(
            f"/api/admin/universities/{uni_id}/set-status/",
            {"status": "SUSPENDED", "reason": "no"},
            format="json",
        )
        assert bad_suspend.status_code == HTTPStatus.BAD_REQUEST

        suspend_res = self.client.post(
            f"/api/admin/universities/{uni_id}/set-status/",
            {"status": "SUSPENDED", "reason": "Pending document verification"},
            format="json",
        )
        assert suspend_res.status_code == HTTPStatus.OK
        university = University.objects.get(pk=uni_id)
        assert not university.user.is_active
        assert university.suspension_reason == "Pending document verification"
        assert university.status_changed_by == self.admin

        patch_active = self.client.patch(
            f"/api/admin/universities/{uni_id}/",
            {"status": "ACTIVE"},
            format="json",
        )
        assert patch_active.status_code == HTTPStatus.OK
        university.refresh_from_db()
        university.user.refresh_from_db()
        assert university.user.is_active
        assert university.suspension_reason == ""

        reset_res = self.client.post(
            f"/api/admin/universities/{uni_id}/reset-password/",
            {"new_password": "New-strong-password-2!"},
            format="json",
        )
        assert reset_res.status_code == HTTPStatus.OK
        university.user.refresh_from_db()
        assert university.user.check_password("New-strong-password-2!")

        delete_res = self.client.delete(f"/api/admin/universities/{uni_id}/")
        assert delete_res.status_code == HTTPStatus.METHOD_NOT_ALLOWED

    def test_admin_agent_creation_password_hashing_and_summary(self):
        self.client.force_authenticate(self.admin)

        bad_agent = self.client.post(
            "/api/admin/agents/",
            {
                "name": "   ",
                "email": "a2@example.com",
                "password": "Strong-agent-password-2!",
            },
            format="json",
        )
        assert bad_agent.status_code == HTTPStatus.BAD_REQUEST

        create_agent = self.client.post(
            "/api/admin/agents/",
            {
                "name": "Agent Two",
                "email": "Agent2@Example.com",
                "password": "Strong-agent-password-2!",
            },
            format="json",
        )
        assert create_agent.status_code == HTTPStatus.CREATED
        agent_id = create_agent.data["id"]

        patch_res = self.client.patch(
            f"/api/admin/agents/{agent_id}/",
            {
                "is_active": False,
                "password": "Updated-strong-password-3!",
                "reason": "Left agency",
            },
            format="json",
        )
        assert patch_res.status_code == HTTPStatus.OK
        agent_user = User.objects.get(pk=agent_id)
        assert not agent_user.is_active
        assert agent_user.deactivation_reason == "Left agency"
        assert agent_user.deactivated_by == self.admin
        assert agent_user.check_password("Updated-strong-password-3!")

        delete_res = self.client.delete(f"/api/admin/agents/{agent_id}/")
        assert delete_res.status_code == HTTPStatus.METHOD_NOT_ALLOWED

        summary_res = self.client.get("/api/admin/summary/")
        assert summary_res.status_code == HTTPStatus.OK
        assert summary_res.data["total_agents"] == EXPECTED_ADMIN_COUNTS
        assert summary_res.data["total_agencies"] == EXPECTED_ADMIN_COUNTS

        agencies_res = self.client.get("/api/admin/agencies/")
        assert agencies_res.status_code == HTTPStatus.OK
        assert len(agencies_res.data) == EXPECTED_ADMIN_COUNTS
        assert agencies_res.data[0]["agents_count"] >= 1
        assert agencies_res.data[0]["agents"][0]["role"] == "OWNER"

        # Blank agency_name or missing password is rejected cleanly
        blank_agency = self.client.post(
            "/api/admin/agents/",
            {
                "agency_name": "   ",
                "name": "Agent Three",
                "email": "a3@example.com",
                "password": "Strong-agent-password-3!",
            },
            format="json",
        )
        assert blank_agency.status_code == HTTPStatus.BAD_REQUEST
        assert "agency_name" in blank_agency.data

        missing_pw = self.client.post(
            "/api/admin/agents/",
            {"name": "Agent Four", "email": "a4@example.com"},
            format="json",
        )
        assert missing_pw.status_code == HTTPStatus.BAD_REQUEST
        assert "password" in missing_pw.data
