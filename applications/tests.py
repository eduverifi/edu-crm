from django.test import TestCase
from rest_framework.test import APIClient

from educonnect.students.models import Student
from educonnect.users.models import User

from .models import Application


class ApplicationPermissionTests(TestCase):
    def setUp(self):
        self.student_user = User.objects.create_user(
            email="student@example.com",
            password="test-password",
            role=User.Role.STUDENT,
        )
        self.student = Student.objects.create(
            user=self.student_user,
            first_name="Student",
        )
        self.other_student = Student.objects.create(first_name="Other")
        self.own_application = Application.objects.create(
            student_id=self.student.id,
            application_number="APP-OWN",
            intake="September 2026",
        )
        self.other_application = Application.objects.create(
            student_id=self.other_student.id,
            application_number="APP-OTHER",
            intake="January 2027",
        )
        self.client = APIClient()

    def test_student_only_sees_their_own_applications(self):
        self.client.force_authenticate(self.student_user)

        response = self.client.get("/api/applications/")

        self.assertEqual(response.status_code, 200)
        self.assertEqual(
            [application["id"] for application in response.data],
            [self.own_application.id],
        )

    def test_student_cannot_create_or_change_application_status(self):
        self.client.force_authenticate(self.student_user)

        create_response = self.client.post(
            "/api/applications/",
            {
                "student_id": self.student.id,
                "application_number": "APP-NEW",
                "intake": "September 2027",
            },
            format="json",
        )
        update_response = self.client.patch(
            f"/api/applications/{self.own_application.id}/status/",
            {"new_status": "submitted"},
            format="json",
        )

        self.assertEqual(create_response.status_code, 403)
        self.assertEqual(update_response.status_code, 403)

    def test_student_cannot_read_another_students_status_history(self):
        self.client.force_authenticate(self.student_user)

        response = self.client.get(
            f"/api/applications/{self.other_application.id}/history/",
        )

        self.assertEqual(response.status_code, 404)

    def test_agent_can_list_all_applications(self):
        agent = User.objects.create_user(
            email="agent@example.com",
            password="test-password",
            role=User.Role.AGENT,
        )
        self.client.force_authenticate(agent)

        response = self.client.get("/api/applications/")

        self.assertEqual(response.status_code, 200)
        self.assertEqual(len(response.data), 2)
