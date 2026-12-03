
from django.test import TestCase
from rest_framework.test import APIClient

from educonnect.users.models import User

from .models import (
    Student,
    StudentIdentity,
    EnglishTest,
    EducationRecord,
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
        )
        self.client = APIClient()
        self.client.force_authenticate(self.user)

    def test_student_can_only_list_their_own_profile(self):
        Student.objects.create(first_name="Other")

        response = self.client.get("/api/students/")

        self.assertEqual(response.status_code, 200)
        self.assertEqual(
            [profile["id"] for profile in response.data],
            [self.student.id],
        )

    def test_student_cannot_create_a_profile(self):
        response = self.client.post(
            "/api/students/",
            {"first_name": "Another"},
            format="json",
        )

        self.assertEqual(response.status_code, 403)

    def test_student_cannot_create_an_identity_record(self):
        response = self.client.post(
            "/api/identities/",
            {
                "student": self.student.id,
                "document_type": "Passport",
                "document_number": "TEST-123",
            },
            format="json",
        )

        self.assertEqual(response.status_code, 403)
