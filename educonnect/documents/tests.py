
import tempfile

from django.contrib.auth import get_user_model
from django.core.exceptions import ValidationError
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import TestCase, override_settings

from rest_framework import status
from rest_framework.test import APIClient

from educonnect.students.models import Student

from .models import Document, MAX_DOCUMENT_SIZE


class DocumentFileValidationTests(TestCase):

    def create_document(self, filename, content):
        return Document(
            document_category=Document.DocumentCategory.SUPPORTING,
            document_name="Validation Test Document",
            document_file=SimpleUploadedFile(
                filename,
                content,
                content_type="application/octet-stream",
            ),
        )

    def test_accepts_all_allowed_file_extensions(self):
        allowed_extensions = ["pdf", "jpg", "jpeg", "png"]

        for extension in allowed_extensions:
            with self.subTest(extension=extension):
                document = self.create_document(
                    f"test.{extension}",
                    b"Test document content",
                )
                document.full_clean()

    def test_rejects_unsupported_file_extension(self):
        document = self.create_document(
            "test.txt",
            b"Test document content",
        )

        with self.assertRaises(ValidationError) as context:
            document.full_clean()

        errors = context.exception.message_dict["document_file"]

        self.assertTrue(
            any("not allowed" in message.lower() for message in errors)
        )

    def test_rejects_file_larger_than_10_mb(self):
        large_content = b"x" * (MAX_DOCUMENT_SIZE + 1)

        document = self.create_document(
            "large.pdf",
            large_content,
        )

        with self.assertRaises(ValidationError) as context:
            document.full_clean()

        errors = context.exception.message_dict["document_file"]

        self.assertIn(
            "Document file size cannot exceed 10 MB.",
            errors,
        )

    def test_accepts_file_exactly_10_mb(self):
        content = b"x" * MAX_DOCUMENT_SIZE

        document = self.create_document(
            "exact_limit.pdf",
            content,
        )

        document.full_clean()


class DocumentAPITests(TestCase):

    def setUp(self):
        # Use a temporary folder for uploaded test documents.
        self.media_directory = tempfile.TemporaryDirectory()
        self.addCleanup(self.media_directory.cleanup)

        self.media_settings = override_settings(
            MEDIA_ROOT=self.media_directory.name
        )
        self.media_settings.enable()
        self.addCleanup(self.media_settings.disable)

        User = get_user_model()

        # Create an Agent account.
        self.agent = User.objects.create_user(
            email="agent@example.com",
            password="test123",
            role="AGENT",
            name="Test Agent",
        )

        # Create the first Student account and profile.
        self.student_user = User.objects.create_user(
            email="student@example.com",
            password="test123",
            role="STUDENT",
            name="Test Student",
        )

        self.student = Student.objects.create(
            user=self.student_user,
            first_name="Test",
            last_name="Student",
        )

        # Create another Student for ownership tests.
        self.other_student_user = User.objects.create_user(
            email="other@example.com",
            password="test123",
            role="STUDENT",
            name="Other Student",
        )

        self.other_student = Student.objects.create(
            user=self.other_student_user,
            first_name="Other",
            last_name="Student",
        )

        self.client = APIClient()
        self.client.force_authenticate(user=self.agent)

        self.document_url = "/api/documents/"

    def create_pdf_file(self, filename="passport.pdf"):
        return SimpleUploadedFile(
            filename,
            b"%PDF-1.4 test document content",
            content_type="application/pdf",
        )

    def create_document(self, student=None, name="Passport"):
        return Document.objects.create(
            student=student.id if student else None,
            document_category=Document.DocumentCategory.IDENTITY,
            document_name=name,
            document_file=self.create_pdf_file(),
        )

    def get_response_items(self, response):
        """Support both paginated and non-paginated API responses."""

        if isinstance(response.data, dict) and "results" in response.data:
            return response.data["results"]

        return response.data

    def test_agent_can_upload_document(self):

        payload = {
            "student": self.student.id,
            "application": 101,
            "document_category": "IDENTITY",
            "document_name": "Passport",
            "document_file": self.create_pdf_file(),
            "expiry_date": "2030-05-20",
        }

        response = self.client.post(
            self.document_url,
            payload,
            format="multipart",
        )

        self.assertEqual(response.status_code, status.HTTP_201_CREATED)

        document = Document.objects.get(document_name="Passport")

        self.assertEqual(document.student, self.student.id)
        self.assertEqual(document.application, 101)
        self.assertEqual(
            document.verification_status,
            Document.VerificationStatus.PENDING,
        )
        self.assertEqual(
            document.file_size,
            len(b"%PDF-1.4 test document content"),
        )

    def test_agent_can_list_documents(self):

        first_document = self.create_document(
            self.student,
            "Passport",
        )

        second_document = self.create_document(
            self.other_student,
            "Degree Certificate",
        )

        response = self.client.get(self.document_url)

        self.assertEqual(response.status_code, status.HTTP_200_OK)

        results = self.get_response_items(response)
        returned_ids = [item["id"] for item in results]

        self.assertIn(first_document.id, returned_ids)
        self.assertIn(second_document.id, returned_ids)

    def test_agent_can_retrieve_document(self):

        document = self.create_document(self.student)

        response = self.client.get(
            f"{self.document_url}{document.id}/"
        )

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data["document_name"], "Passport")

    def test_student_can_view_only_their_documents(self):

        own_document = self.create_document(
            self.student,
            "My Passport",
        )

        other_document = self.create_document(
            self.other_student,
            "Other Student Passport",
        )

        self.client.force_authenticate(user=self.student_user)

        response = self.client.get(self.document_url)

        self.assertEqual(response.status_code, status.HTTP_200_OK)

        results = self.get_response_items(response)
        returned_ids = [item["id"] for item in results]

        self.assertIn(own_document.id, returned_ids)
        self.assertNotIn(other_document.id, returned_ids)

    def test_student_cannot_retrieve_another_students_document(self):

        document = self.create_document(self.other_student)

        self.client.force_authenticate(user=self.student_user)

        response = self.client.get(
            f"{self.document_url}{document.id}/"
        )

        self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)

    def test_student_cannot_upload_document(self):

        self.client.force_authenticate(user=self.student_user)

        payload = {
            "student": self.student.id,
            "document_category": "IDENTITY",
            "document_name": "Passport",
            "document_file": self.create_pdf_file(),
        }

        response = self.client.post(
            self.document_url,
            payload,
            format="multipart",
        )

        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)

    def test_unauthenticated_user_cannot_access_documents(self):

        self.client.force_authenticate(user=None)

        response = self.client.get(self.document_url)

        self.assertIn(
            response.status_code,
            [
                status.HTTP_401_UNAUTHORIZED,
                status.HTTP_403_FORBIDDEN,
            ],
        )

    def test_agent_can_verify_document(self):

        document = self.create_document(self.student)

        payload = {
            "verification_status": "VERIFIED",
            "review_comments": "Documents checked successfully.",
        }

        response = self.client.patch(
            f"{self.document_url}{document.id}/verification/",
            payload,
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_200_OK)

        document.refresh_from_db()

        self.assertEqual(
            document.verification_status,
            Document.VerificationStatus.VERIFIED,
        )
        self.assertEqual(document.verified_by, self.agent)
        self.assertIsNotNone(document.verification_date)
        self.assertEqual(
            document.review_comments,
            "Documents checked successfully.",
        )

    def test_agent_can_reject_document(self):

        document = self.create_document(self.student)

        payload = {
            "verification_status": "REJECTED",
            "review_comments": "Document is unclear.",
        }

        response = self.client.patch(
            f"{self.document_url}{document.id}/verification/",
            payload,
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_200_OK)

        document.refresh_from_db()

        self.assertEqual(
            document.verification_status,
            Document.VerificationStatus.REJECTED,
        )
        self.assertEqual(document.verified_by, self.agent)
        self.assertIsNotNone(document.verification_date)

    def test_admin_and_university_cannot_access_documents(self):

        User = get_user_model()

        for role in ["ADMIN", "UNIVERSITY"]:
            with self.subTest(role=role):

                user = User.objects.create_user(
                    email=f"{role.lower()}@example.com",
                    password="test123",
                    role=role,
                    name=f"Test {role}",
                )

                self.client.force_authenticate(user=user)

                response = self.client.get(self.document_url)

                self.assertEqual(
                    response.status_code,
                    status.HTTP_403_FORBIDDEN,
                )

    def test_api_rejects_unsupported_file_extension(self):

        payload = {
            "student": self.student.id,
            "document_category": "IDENTITY",
            "document_name": "Invalid Document",
            "document_file": SimpleUploadedFile(
                "document.txt",
                b"Invalid file content",
                content_type="text/plain",
            ),
        }

        response = self.client.post(
            self.document_url,
            payload,
            format="multipart",
        )

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)

        self.assertFalse(
            Document.objects.filter(
                document_name="Invalid Document"
            ).exists()
        )
