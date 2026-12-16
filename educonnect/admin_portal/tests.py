from django.test import TestCase
from rest_framework.test import APIClient

from educonnect.agencies.models import Agency, AgencyMember
from educonnect.universities.models import University
from educonnect.users.models import User


class AdminPortalAPITests(TestCase):
    def setUp(self):
        self.admin = User.objects.create_user(
            email="admin@example.com",
            password="Strong-admin-password-1!",
            role=User.Role.ADMIN,
            name="Platform Admin",
        )
        self.agent = User.objects.create_user(
            email="agent@example.com",
            password="Strong-agent-password-1!",
            role=User.Role.AGENT,
            name="Agent One",
        )
        self.agency = Agency.objects.create(name="Agency One", status=Agency.Status.ACTIVE)
        AgencyMember.objects.create(
            agency=self.agency,
            user=self.agent,
            role=AgencyMember.Role.OWNER,
            is_active=True,
        )
        self.client = APIClient()

    def test_non_admin_cannot_access_admin_endpoints(self):
        self.client.force_authenticate(self.agent)
        for endpoint in ("/api/admin/summary/", "/api/admin/universities/", "/api/admin/agents/"):
            res = self.client.get(endpoint)
            self.assertEqual(res.status_code, 403)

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
        self.assertEqual(create_res.status_code, 201)
        uni_id = create_res.data["id"]

        bad_suspend = self.client.post(
            f"/api/admin/universities/{uni_id}/set-status/",
            {"status": "SUSPENDED", "reason": "no"},
            format="json",
        )
        self.assertEqual(bad_suspend.status_code, 400)

        suspend_res = self.client.post(
            f"/api/admin/universities/{uni_id}/set-status/",
            {"status": "SUSPENDED", "reason": "Pending document verification"},
            format="json",
        )
        self.assertEqual(suspend_res.status_code, 200)
        university = University.objects.get(pk=uni_id)
        self.assertFalse(university.user.is_active)
        self.assertEqual(university.suspension_reason, "Pending document verification")
        self.assertEqual(university.status_changed_by, self.admin)

        patch_active = self.client.patch(
            f"/api/admin/universities/{uni_id}/",
            {"status": "ACTIVE"},
            format="json",
        )
        self.assertEqual(patch_active.status_code, 200)
        university.refresh_from_db()
        university.user.refresh_from_db()
        self.assertTrue(university.user.is_active)
        self.assertEqual(university.suspension_reason, "")

        reset_res = self.client.post(
            f"/api/admin/universities/{uni_id}/reset-password/",
            {"new_password": "New-strong-password-2!"},
            format="json",
        )
        self.assertEqual(reset_res.status_code, 200)
        university.user.refresh_from_db()
        self.assertTrue(university.user.check_password("New-strong-password-2!"))

        delete_res = self.client.delete(f"/api/admin/universities/{uni_id}/")
        self.assertEqual(delete_res.status_code, 405)

    def test_admin_agent_creation_password_hashing_and_summary(self):
        self.client.force_authenticate(self.admin)

        bad_agent = self.client.post(
            "/api/admin/agents/",
            {"name": "   ", "email": "a2@example.com", "password": "Strong-agent-password-2!"},
            format="json",
        )
        self.assertEqual(bad_agent.status_code, 400)

        create_agent = self.client.post(
            "/api/admin/agents/",
            {
                "name": "Agent Two",
                "email": "Agent2@Example.com",
                "password": "Strong-agent-password-2!",
            },
            format="json",
        )
        self.assertEqual(create_agent.status_code, 201)
        agent_id = create_agent.data["id"]

        patch_res = self.client.patch(
            f"/api/admin/agents/{agent_id}/",
            {"is_active": False, "password": "Updated-strong-password-3!", "reason": "Left agency"},
            format="json",
        )
        self.assertEqual(patch_res.status_code, 200)
        agent_user = User.objects.get(pk=agent_id)
        self.assertFalse(agent_user.is_active)
        self.assertEqual(agent_user.deactivation_reason, "Left agency")
        self.assertEqual(agent_user.deactivated_by, self.admin)
        self.assertTrue(agent_user.check_password("Updated-strong-password-3!"))

        delete_res = self.client.delete(f"/api/admin/agents/{agent_id}/")
        self.assertEqual(delete_res.status_code, 405)

        summary_res = self.client.get("/api/admin/summary/")
        self.assertEqual(summary_res.status_code, 200)
        self.assertEqual(summary_res.data["total_agents"], 2)
        self.assertEqual(summary_res.data["total_agencies"], 2)

        agencies_res = self.client.get("/api/admin/agencies/")
        self.assertEqual(agencies_res.status_code, 200)
        self.assertEqual(len(agencies_res.data), 2)
        self.assertGreaterEqual(agencies_res.data[0]["agents_count"], 1)
        self.assertEqual(agencies_res.data[0]["agents"][0]["role"], "OWNER")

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
        self.assertEqual(blank_agency.status_code, 400)
        self.assertIn("agency_name", blank_agency.data)

        missing_pw = self.client.post(
            "/api/admin/agents/",
            {"name": "Agent Four", "email": "a4@example.com"},
            format="json",
        )
        self.assertEqual(missing_pw.status_code, 400)
        self.assertIn("password", missing_pw.data)