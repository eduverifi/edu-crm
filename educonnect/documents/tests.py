from django.db import IntegrityError, transaction
import json
import tempfile
from datetime import date

from django.contrib.auth import get_user_model
from django.core.exceptions import ValidationError
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import TestCase, override_settings
from rest_framework import status
from rest_framework.test import APIClient

from educonnect.applications.models import Application
from educonnect.courses.models import Course
from educonnect.departments.models import Department
from educonnect.students.models import (
    Student,
    StudentIdentity,
    EnglishTest,
    EducationRecord,
    WorkExperience,
)
from educonnect.universities.models import University

from .models import MAX_DOCUMENT_SIZE, Document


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
        for extension in ["pdf", "jpg", "jpeg", "png"]:
            with self.subTest(extension=extension):
                document = self.create_document(f"test.{extension}", b"Test document content")
                document.full_clean()

    def test_rejects_unsupported_file_extension(self):
        document = self.create_document("test.txt", b"Test document content")
        with self.assertRaises(ValidationError) as context:
            document.full_clean()
        errors = context.exception.message_dict["document_file"]
        self.assertTrue(any("not allowed" in message.lower() for message in errors))

    def test_rejects_file_larger_than_10_mb(self):
        document = self.create_document("large.pdf", b"x" * (MAX_DOCUMENT_SIZE + 1))
        with self.assertRaises(ValidationError) as context:
            document.full_clean()
        errors = context.exception.message_dict["document_file"]
        self.assertIn("Document file size cannot exceed 10 MB.", errors)

    def test_accepts_file_exactly_10_mb(self):
        document = self.create_document("exact_limit.pdf", b"x" * MAX_DOCUMENT_SIZE)
        document.full_clean()


class DocumentAPITests(TestCase):
    def setUp(self):
        self.media_directory = tempfile.TemporaryDirectory()
        self.addCleanup(self.media_directory.cleanup)

        self.media_settings = override_settings(
            MEDIA_ROOT=self.media_directory.name,
            PROTECTED_MEDIA_ROOT=self.media_directory.name,
        )
        self.media_settings.enable()
        self.addCleanup(self.media_settings.disable)

        User = get_user_model()
        self.agent = User.objects.create_user(
            email="agent@example.com",
            password="test-password",
            role="AGENT",
            name="Test Agent",
        )
        self.student_user = User.objects.create_user(
            email="student@example.com",
            password="test-password",
            role="STUDENT",
            name="Test Student",
        )
        self.student = Student.objects.create(
            user=self.student_user,
            first_name="Test",
            last_name="Student",
        )
        self.other_student_user = User.objects.create_user(
            email="other@example.com",
            password="test-password",
            role="STUDENT",
            name="Other Student",
        )
        self.other_student = Student.objects.create(
            user=self.other_student_user,
            first_name="Other",
            last_name="Student",
        )

        self.uni_user = User.objects.create_user(
            email="uni@example.com",
            password="test-password",
            role="UNIVERSITY",
            name="Uni One",
        )
        self.university = University.objects.create(
            user=self.uni_user,
            name="Alpha University",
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
            course_name="BSc CS",
            seat_available=20,
            application_start_date=date(2026, 1, 1),
            application_end_date=date(2026, 12, 31),
            status=Course.Status.ACTIVE,
        )
        self.application = Application.objects.create(
            student=self.student,
            university=self.university,
            course=self.course,
            application_number="APP-DOC-1",
            intake="September 2026",
        )
        self.other_application = Application.objects.create(
            student=self.other_student,
            university=self.university,
            course=self.course,
            application_number="APP-DOC-2",
            intake="January 2027",
        )

        self.client = APIClient()
        self.client.force_authenticate(user=self.agent)
        self.document_url = "/api/documents/"

    def create_pdf_file(self, filename="passport.pdf", content=b"%PDF-1.4 test document content"):
        return SimpleUploadedFile(filename, content, content_type="application/pdf")

    def create_document(self, student=None, application=None, name="Passport"):
        return Document.objects.create(
            student=student,
            application=application,
            document_category=Document.DocumentCategory.IDENTITY,
            document_name=name,
            document_file=self.create_pdf_file(),
        )

    def get_response_items(self, response):
        if isinstance(response.data, dict) and "results" in response.data:
            return response.data["results"]
        return response.data

    def test_agent_can_upload_document_with_real_foreign_keys(self):
        payload = {
            "student": self.student.id,
            "application": self.application.id,
            "document_category": "IDENTITY",
            "document_name": "Passport",
            "document_file": self.create_pdf_file(),
            "expiry_date": "2030-05-20",
        }
        response = self.client.post(self.document_url, payload, format="multipart")
        self.assertEqual(response.status_code, status.HTTP_201_CREATED)

        document = Document.objects.get(document_name="Passport")
        self.assertEqual(document.student_id, self.student.id)
        self.assertEqual(document.application_id, self.application.id)
        self.assertEqual(document.verification_status, Document.VerificationStatus.PENDING)
        self.assertEqual(document.file_size, len(b"%PDF-1.4 test document content"))

    def test_agent_can_download_replace_and_delete_document(self):
        document = self.create_document(self.student, self.application, "Passport")
        old_name = document.document_file.name

        # Download
        dl_response = self.client.get(f"{self.document_url}{document.id}/download/")
        self.assertEqual(dl_response.status_code, status.HTTP_200_OK)
        self.assertEqual(b"".join(dl_response.streaming_content), b"%PDF-1.4 test document content")

        # Replace file
        replace_response = self.client.patch(
            f"{self.document_url}{document.id}/",
            {"document_file": self.create_pdf_file("new_passport.pdf", b"%PDF-1.4 updated")},
            format="multipart",
        )
        self.assertEqual(replace_response.status_code, status.HTTP_200_OK)
        document.refresh_from_db()
        self.assertFalse(document.document_file.storage.exists(old_name))
        self.assertEqual(document.original_filename, "new_passport.pdf")

        # Delete
        new_name = document.document_file.name
        del_response = self.client.delete(f"{self.document_url}{document.id}/")
        self.assertEqual(del_response.status_code, status.HTTP_204_NO_CONTENT)
        self.assertFalse(Document.objects.filter(pk=document.pk).exists())
        self.assertFalse(document.document_file.storage.exists(new_name))

    def test_attach_document_validates_student_ownership(self):
        document = self.create_document(self.student, None, "Transcript")

        bad_res = self.client.post(
            f"{self.document_url}{document.id}/attach/",
            {"application": self.other_application.id},
            format="json",
        )
        self.assertEqual(bad_res.status_code, status.HTTP_400_BAD_REQUEST)

        ok_res = self.client.post(
            f"{self.document_url}{document.id}/attach/",
            {"application": self.application.id},
            format="json",
        )
        self.assertEqual(ok_res.status_code, status.HTTP_200_OK)
        document.refresh_from_db()
        self.assertEqual(document.application_id, self.application.id)

    def test_student_can_view_and_download_only_own_documents(self):
        own_doc = self.create_document(self.student, None, "My Passport")
        other_doc = self.create_document(self.other_student, None, "Other Passport")

        self.client.force_authenticate(user=self.student_user)
        list_res = self.client.get(self.document_url)
        self.assertEqual(list_res.status_code, status.HTTP_200_OK)
        ids = [item["id"] for item in self.get_response_items(list_res)]
        self.assertIn(own_doc.id, ids)
        self.assertNotIn(other_doc.id, ids)

        self.assertEqual(
            self.client.get(f"{self.document_url}{own_doc.id}/download/").status_code,
            status.HTTP_200_OK,
        )
        self.assertEqual(
            self.client.get(f"{self.document_url}{other_doc.id}/download/").status_code,
            status.HTTP_404_NOT_FOUND,
        )
        self.assertEqual(
            self.client.delete(f"{self.document_url}{own_doc.id}/").status_code,
            status.HTTP_403_FORBIDDEN,
        )

    def test_university_can_read_attached_documents_only(self):
        attached_doc = self.create_document(self.student, self.application, "Attached Doc")
        unattached_doc = self.create_document(self.student, None, "Private Doc")

        self.client.force_authenticate(user=self.uni_user)
        list_res = self.client.get(self.document_url)
        self.assertEqual(list_res.status_code, status.HTTP_200_OK)
        ids = [item["id"] for item in self.get_response_items(list_res)]
        self.assertIn(attached_doc.id, ids)
        self.assertNotIn(unattached_doc.id, ids)

        self.assertEqual(
            self.client.get(f"{self.document_url}{attached_doc.id}/download/").status_code,
            status.HTTP_200_OK,
        )
        self.assertEqual(
            self.client.get(f"{self.document_url}{unattached_doc.id}/download/").status_code,
            status.HTTP_404_NOT_FOUND,
        )

    def test_agent_can_verify_and_reject_document(self):
        document = self.create_document(self.student)
        res = self.client.patch(
            f"{self.document_url}{document.id}/verification/",
            {"verification_status": "VERIFIED", "review_comments": "Looks good"},
            format="json",
        )
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        document.refresh_from_db()
        self.assertEqual(document.verification_status, Document.VerificationStatus.VERIFIED)
        self.assertEqual(document.verified_by, self.agent)

    def test_api_rejects_unsupported_file_extension(self):
        payload = {
            "student": self.student.id,
            "document_category": "IDENTITY",
            "document_name": "Invalid Document",
            "document_file": SimpleUploadedFile("doc.txt", b"Invalid", content_type="text/plain"),
        }
        response = self.client.post(self.document_url, payload, format="multipart")
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)



    def test_agent_can_upload_passport_with_identity_details(self):
        payload = {
            "student": self.student.id,
            "application": self.application.id,
            "document_category": "IDENTITY",
            "document_name": "Passport",
            "document_file": self.create_pdf_file(
                "passport_with_details.pdf"
            ),
            "details": json.dumps({
                "document_type": "PASSPORT",
                "document_number": "P1234567",
                "full_name_on_document": "Test Student",
                "issuing_country": "India",
                "date_of_birth_on_document": "2000-01-15",
                "document_issue_date": "2020-01-01",
                "document_expiry_date": "2030-01-01",
                "is_primary_identity_document": True,
            }),
        }

        response = self.client.post(
            f"{self.document_url}upload-with-details/",
            payload,
            format="multipart",
        )

        self.assertEqual(
            response.status_code,
            status.HTTP_201_CREATED,
            response.data,
        )

        document = Document.objects.get(pk=response.data["id"])

        identity = StudentIdentity.objects.get(
            student=self.student,
            document_number="P1234567",
        )

        self.assertEqual(document.student_id, self.student.id)
        self.assertEqual(document.application_id, self.application.id)
        self.assertEqual(document.identity_record_id, identity.id)
        self.assertEqual(identity.full_name_on_document, "Test Student")
        self.assertEqual(
            document.verification_status,
            Document.VerificationStatus.PENDING,
        )
        self.assertTrue(
            document.document_file.storage.exists(
                document.document_file.name
            )
        )



    def test_agent_can_upload_english_test_with_details(self):
        payload = {
            "student": self.student.id,
            "document_category": "ENGLISH_TEST",
            "document_name": "IELTS Certificate",
            "document_file": self.create_pdf_file(
                "ielts_certificate.pdf"
            ),
            "details": json.dumps({
                "english_test_type": "IELTS",
                "test_date": "2026-10-15",
                "test_registration_reference_number": "IELTS123456",
                "overall_score": "7.5",
                "listening_score": "8.0",
                "reading_score": "7.5",
                "writing_score": "7.0",
                "speaking_score": "7.0",
            }),
        }

        response = self.client.post(
            f"{self.document_url}upload-with-details/",
            payload,
            format="multipart",
        )

        self.assertEqual(
            response.status_code,
            status.HTTP_201_CREATED,
            response.data,
        )

        document = Document.objects.get(pk=response.data["id"])

        english_record = EnglishTest.objects.get(
            student=self.student,
            english_test_type="IELTS",
        )

        self.assertEqual(
            document.english_test_record_id,
            english_record.id,
        )
        self.assertEqual(document.student_id, self.student.id)
        self.assertEqual(float(english_record.overall_score), 7.5)
        self.assertEqual(
            document.verification_status,
            Document.VerificationStatus.PENDING,
        )

    def test_agent_can_upload_education_certificate_with_details(self):
        payload = {
            "student": self.student.id,
            "document_category": "SECONDARY_EDUCATION",
            "document_name": "SSLC Certificate",
            "document_file": self.create_pdf_file(
                "sslc_certificate.pdf"
            ),
            "details": json.dumps({
                # "education_level": "SECONDARY",
                "country_of_study": "India",
                "school_name": "ABC Higher Secondary School",
                "qualification_name": "SSLC",
                "field_of_study": "General Education",
                "start_date": "2015-06-01",
                "completed_status": True,
                "completion_date": "2020-03-15",
                "grade_percentage_score": "90%",
                "gpa_cgpa_final_grade": "A+",
            }),
        }

        response = self.client.post(
            f"{self.document_url}upload-with-details/",
            payload,
            format="multipart",
        )

        self.assertEqual(
            response.status_code,
            status.HTTP_201_CREATED,
            response.data,
        )

        document = Document.objects.get(pk=response.data["id"])

        education = EducationRecord.objects.get(
            student=self.student,
            qualification_name="SSLC",
        )

        self.assertEqual(
            document.education_record_id,
            education.id,
        )
        self.assertEqual(document.student_id, self.student.id)
        self.assertEqual(education.education_level, "SECONDARY")
        self.assertTrue(education.completed_status)
        self.assertEqual(
            document.verification_status,
            Document.VerificationStatus.PENDING,
        )


    def test_agent_can_upload_work_experience_letter_with_details(self):
        payload = {
            "student": self.student.id,
            "document_category": "WORK_EXPERIENCE",
            "document_name": "Experience Letter",
            "document_file": self.create_pdf_file(
                "experience_letter.pdf"
            ),
            "details": json.dumps({
                "employer_company_name": "ABC Technologies",
                "job_title": "Software Developer",
                "country_of_employment": "India",
                "employment_type": "Full-time",
                "start_date": "2022-01-01",
                "end_date": "2025-01-01",
                "currently_employed": False,
            }),
        }

        response = self.client.post(
            f"{self.document_url}upload-with-details/",
            payload,
            format="multipart",
        )

        self.assertEqual(
            response.status_code,
            status.HTTP_201_CREATED,
            response.data,
        )

        document = Document.objects.get(pk=response.data["id"])

        work_record = WorkExperience.objects.get(
            student=self.student,
            employer_company_name="ABC Technologies",
        )

        self.assertEqual(
            document.work_experience_record_id,
            work_record.id,
        )
        self.assertEqual(document.student_id, self.student.id)
        self.assertEqual(work_record.job_title, "Software Developer")
        self.assertFalse(work_record.currently_employed)
        self.assertEqual(
            document.verification_status,
            Document.VerificationStatus.PENDING,
        )


    def test_upload_rejects_incomplete_passport_details(self):
        payload = {
            "student": self.student.id,
            "document_category": "IDENTITY",
            "document_name": "Incomplete Passport",
            "document_file": self.create_pdf_file(
                "incomplete_passport.pdf"
            ),
            "details": json.dumps({
                "document_type": "PASSPORT",
                "full_name_on_document": "Test Student",
                "issuing_country": "India",
            }),
        }

        response = self.client.post(
            f"{self.document_url}upload-with-details/",
            payload,
            format="multipart",
        )

        self.assertEqual(
            response.status_code,
            status.HTTP_400_BAD_REQUEST,
        )

        # Neither database record should be created.
        self.assertEqual(Document.objects.count(), 0)
        self.assertEqual(StudentIdentity.objects.count(), 0)


    def test_upload_rejects_application_belonging_to_another_student(self):
        payload = {
            "student": self.student.id,
            "application": self.other_application.id,
            "document_category": "IDENTITY",
            "document_name": "Passport",
            "document_file": self.create_pdf_file(
                "wrong_student_passport.pdf"
            ),
            "details": json.dumps({
                "document_type": "PASSPORT",
                "document_number": "P9876543",
                "full_name_on_document": "Test Student",
                "issuing_country": "India",
            }),
        }

        response = self.client.post(
            f"{self.document_url}upload-with-details/",
            payload,
            format="multipart",
        )

        self.assertEqual(
            response.status_code,
            status.HTTP_400_BAD_REQUEST,
        )

        self.assertIn("application", response.data)

        self.assertEqual(Document.objects.count(), 0)
        self.assertEqual(StudentIdentity.objects.count(), 0)


    def test_student_cannot_upload_document_with_details(self):
        self.client.force_authenticate(user=self.student_user)

        payload = {
            "student": self.student.id,
            "document_category": "IDENTITY",
            "document_name": "Unauthorized Passport",
            "document_file": self.create_pdf_file(
                "unauthorized_passport.pdf"
            ),
            "details": json.dumps({
                "document_type": "PASSPORT",
                "document_number": "P1239876",
                "full_name_on_document": "Test Student",
                "issuing_country": "India",
            }),
        }

        response = self.client.post(
            f"{self.document_url}upload-with-details/",
            payload,
            format="multipart",
        )

        self.assertEqual(
            response.status_code,
            status.HTTP_403_FORBIDDEN,
        )

        self.assertEqual(Document.objects.count(), 0)
        self.assertEqual(StudentIdentity.objects.count(), 0)

    def test_new_primary_identity_unsets_previous_primary(self):
        # Upload the first identity document as primary.
        first_payload = {
            "student": self.student.id,
            "document_category": "IDENTITY",
            "document_name": "Passport",
            "document_file": self.create_pdf_file("passport_primary.pdf"),
            "details": json.dumps({
                "document_type": "PASSPORT",
                "document_number": "P1111111",
                "full_name_on_document": "Test Student",
                "issuing_country": "India",
                "is_primary_identity_document": True,
            }),
        }

        first_response = self.client.post(
            f"{self.document_url}upload-with-details/",
            first_payload,
            format="multipart",
        )

        self.assertEqual(first_response.status_code, status.HTTP_201_CREATED)

        first_identity = StudentIdentity.objects.get(
            document_number="P1111111"
        )
        self.assertTrue(first_identity.is_primary_identity_document)

        # Upload another identity document as primary.
        second_payload = {
            "student": self.student.id,
            "document_category": "IDENTITY",
            "document_name": "National ID",
            "document_file": self.create_pdf_file("national_id_primary.pdf"),
            "details": json.dumps({
                "document_type": "NATIONAL_ID",
                "document_number": "N2222222",
                "full_name_on_document": "Test Student",
                "issuing_country": "India",
                "is_primary_identity_document": True,
            }),
        }

        second_response = self.client.post(
            f"{self.document_url}upload-with-details/",
            second_payload,
            format="multipart",
        )

        self.assertEqual(
            second_response.status_code,
            status.HTTP_201_CREATED,
            second_response.data,
        )

        first_identity.refresh_from_db()

        second_identity = StudentIdentity.objects.get(
            document_number="N2222222"
        )

        self.assertFalse(first_identity.is_primary_identity_document)
        self.assertTrue(second_identity.is_primary_identity_document)

        # Exactly one identity document must be primary.
        primary_count = StudentIdentity.objects.filter(
            student=self.student,
            is_primary_identity_document=True,
        ).count()

        self.assertEqual(primary_count, 1)


    def test_non_primary_identity_upload_keeps_existing_primary(self):
        # First upload a primary Passport.
        first_payload = {
            "student": self.student.id,
            "document_category": "IDENTITY",
            "document_name": "Passport",
            "document_file": self.create_pdf_file("passport_main.pdf"),
            "details": json.dumps({
                "document_type": "PASSPORT",
                "document_number": "P3333333",
                "is_primary_identity_document": True,
            }),
        }

        first_response = self.client.post(
            f"{self.document_url}upload-with-details/",
            first_payload,
            format="multipart",
        )

        self.assertEqual(first_response.status_code, status.HTTP_201_CREATED)

        # Upload another identity document without selecting primary.
        second_payload = {
            "student": self.student.id,
            "document_category": "IDENTITY",
            "document_name": "National ID",
            "document_file": self.create_pdf_file("national_id_secondary.pdf"),
            "details": json.dumps({
                "document_type": "NATIONAL_ID",
                "document_number": "N4444444",
                "is_primary_identity_document": False,
            }),
        }

        second_response = self.client.post(
            f"{self.document_url}upload-with-details/",
            second_payload,
            format="multipart",
        )

        self.assertEqual(second_response.status_code, status.HTTP_201_CREATED)

        first_identity = StudentIdentity.objects.get(
            document_number="P3333333"
        )
        second_identity = StudentIdentity.objects.get(
            document_number="N4444444"
        )

        self.assertTrue(first_identity.is_primary_identity_document)
        self.assertFalse(second_identity.is_primary_identity_document)

    def test_database_prevents_two_primary_identity_documents_for_one_student(self):
        StudentIdentity.objects.create(
            student=self.student,
            document_type="PASSPORT",
            document_number="P5555555",
            is_primary_identity_document=True,
        )

        with self.assertRaises(IntegrityError):
            with transaction.atomic():
                StudentIdentity.objects.create(
                    student=self.student,
                    document_type="NATIONAL_ID",
                    document_number="N5555555",
                    is_primary_identity_document=True,
                )

        primary_count = StudentIdentity.objects.filter(
            student=self.student,
            is_primary_identity_document=True,
        ).count()

        self.assertEqual(primary_count, 1)
