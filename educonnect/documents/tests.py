import json
import tempfile
from datetime import date

import pytest
from django.contrib.auth import get_user_model
from django.core.exceptions import ValidationError
from django.core.files.uploadedfile import SimpleUploadedFile
from django.db import IntegrityError
from django.db import transaction
from django.test import TestCase
from django.test import override_settings
from rest_framework import status
from rest_framework.test import APIClient

from educonnect.agencies.models import Agency
from educonnect.agencies.models import AgencyMember
from educonnect.applications.models import Application
from educonnect.courses.models import Course
from educonnect.departments.models import Department
from educonnect.students.models import EducationRecord
from educonnect.students.models import EnglishTest
from educonnect.students.models import Student
from educonnect.students.models import StudentAgencyLink
from educonnect.students.models import StudentIdentity
from educonnect.students.models import WorkExperience
from educonnect.universities.models import University

from .models import MAX_DOCUMENT_SIZE
from .models import Document

TEST_PASSWORD = "test-password"  # noqa: S105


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
                document = self.create_document(
                    f"test.{extension}",
                    b"Test document content",
                )
                document.full_clean()

    def test_rejects_unsupported_file_extension(self):
        document = self.create_document("test.txt", b"Test document content")
        with pytest.raises(ValidationError) as context:
            document.full_clean()
        errors = context.value.message_dict["document_file"]
        assert any("not allowed" in message.lower() for message in errors)

    def test_rejects_file_larger_than_10_mb(self):
        document = self.create_document("large.pdf", b"x" * (MAX_DOCUMENT_SIZE + 1))
        with pytest.raises(ValidationError) as context:
            document.full_clean()
        errors = context.value.message_dict["document_file"]
        assert "Document file size cannot exceed 10 MB." in errors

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

        user_model = get_user_model()
        self.admin = user_model.objects.create_user(
            email="admin@example.com",
            password=TEST_PASSWORD,
            role="ADMIN",
            name="Admin User",
        )
        self.agent = user_model.objects.create_user(
            email="agent@example.com",
            password=TEST_PASSWORD,
            role="AGENT",
            name="Agency One",
        )
        self.agency_org = Agency.objects.create(
            name="Agency One",
            status=Agency.Status.ACTIVE,
        )
        AgencyMember.objects.create(
            agency=self.agency_org,
            user=self.agent,
            role=AgencyMember.Role.OWNER,
            is_active=True,
        )
        self.agent_two = user_model.objects.create_user(
            email="agent2@example.com",
            password=TEST_PASSWORD,
            role="AGENT",
            name="Agency Two",
        )
        self.agency_org_two = Agency.objects.create(
            name="Agency Two",
            status=Agency.Status.ACTIVE,
        )
        AgencyMember.objects.create(
            agency=self.agency_org_two,
            user=self.agent_two,
            role=AgencyMember.Role.OWNER,
            is_active=True,
        )
        self.student_user = user_model.objects.create_user(
            email="student@example.com",
            password=TEST_PASSWORD,
            role="STUDENT",
            name="Test Student",
        )
        self.student = Student.objects.create(
            user=self.student_user,
            first_name="Test",
            last_name="Student",
        )
        self.other_student_user = user_model.objects.create_user(
            email="other@example.com",
            password=TEST_PASSWORD,
            role="STUDENT",
            name="Other Student",
        )
        self.other_student = Student.objects.create(
            user=self.other_student_user,
            first_name="Other",
            last_name="Student",
        )
        StudentAgencyLink.objects.create(
            student=self.student,
            agency=self.agency_org,
            status=StudentAgencyLink.Status.APPROVED,
        )
        StudentAgencyLink.objects.create(
            student=self.student,
            agency=self.agency_org_two,
            status=StudentAgencyLink.Status.APPROVED,
        )

        self.uni_user = user_model.objects.create_user(
            email="uni@example.com",
            password=TEST_PASSWORD,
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
        self.client.force_authenticate(user=self.student_user)
        self.document_url = "/api/documents/"

    def create_pdf_file(
        self,
        filename="passport.pdf",
        content=b"%PDF-1.4 test document content",
    ):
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

    def test_student_can_upload_replace_and_delete_own_document(self):
        payload = {
            "application": self.application.id,
            "document_category": "IDENTITY",
            "document_name": "Passport",
            "document_file": self.create_pdf_file(),
            "expiry_date": "2030-05-20",
        }
        response = self.client.post(self.document_url, payload, format="multipart")
        assert response.status_code == status.HTTP_201_CREATED

        document = Document.objects.get(document_name="Passport")
        assert document.student_id == self.student.id
        assert document.application_id == self.application.id
        assert document.verification_status == Document.VerificationStatus.PENDING
        old_name = document.document_file.name

        dl_response = self.client.get(f"{self.document_url}{document.id}/download/")
        assert dl_response.status_code == status.HTTP_200_OK
        assert (
            b"".join(dl_response.streaming_content) == b"%PDF-1.4 test document content"
        )

        # Linked agency verifies, then student replaces -> resets to PENDING
        self.client.force_authenticate(user=self.agent)
        assert (
            self.client.patch(
                f"{self.document_url}{document.id}/verification/",
                {"verification_status": "VERIFIED"},
                format="json",
            ).status_code
            == status.HTTP_200_OK
        )

        self.client.force_authenticate(user=self.student_user)
        replace_response = self.client.patch(
            f"{self.document_url}{document.id}/",
            {
                "document_file": self.create_pdf_file(
                    "new_passport.pdf",
                    b"%PDF-1.4 updated",
                ),
            },
            format="multipart",
        )
        assert replace_response.status_code == status.HTTP_200_OK
        document.refresh_from_db()
        assert not document.document_file.storage.exists(old_name)
        assert document.original_filename == "new_passport.pdf"
        assert document.verification_status == Document.VerificationStatus.PENDING
        assert document.verified_by is None
        assert document.verified_by_agency is None

        new_name = document.document_file.name
        del_response = self.client.delete(f"{self.document_url}{document.id}/")
        assert del_response.status_code == status.HTTP_204_NO_CONTENT
        assert not Document.objects.filter(pk=document.pk).exists()
        assert not document.document_file.storage.exists(new_name)

    def test_attach_blocks_rejected_but_allows_pending_or_verified(self):
        document = self.create_document(self.student, None, "Transcript")

        # Student cannot verify own document
        assert (
            self.client.patch(
                f"{self.document_url}{document.id}/verification/",
                {"verification_status": "VERIFIED"},
                format="json",
            ).status_code
            == status.HTTP_403_FORBIDDEN
        )

        # Linked agency rejects -> cannot be attached while REJECTED
        self.client.force_authenticate(user=self.agent)
        assert (
            self.client.patch(
                f"{self.document_url}{document.id}/verification/",
                {"verification_status": "REJECTED", "review_comments": "Blurry scan"},
                format="json",
            ).status_code
            == status.HTTP_200_OK
        )

        self.client.force_authenticate(user=self.student_user)
        assert (
            self.client.post(
                f"{self.document_url}{document.id}/attach/",
                {"application": self.application.id},
                format="json",
            ).status_code
            == status.HTTP_400_BAD_REQUEST
        )

        # Replacing resets to PENDING -> now attachable
        assert (
            self.client.patch(
                f"{self.document_url}{document.id}/",
                {"document_file": self.create_pdf_file("clear.pdf", b"%PDF-1.4 clear")},
                format="multipart",
            ).status_code
            == status.HTTP_200_OK
        )
        ok_res = self.client.post(
            f"{self.document_url}{document.id}/attach/",
            {"application": self.application.id},
            format="json",
        )
        assert ok_res.status_code == status.HTTP_200_OK
        document.refresh_from_db()
        assert document.application_id == self.application.id

    def test_approved_agency_can_view_and_verify_linked_only_cannot_upload(self):
        linked_doc = self.create_document(self.student, None, "Linked Passport")
        unlinked_doc = self.create_document(
            self.other_student,
            None,
            "Unlinked Passport",
        )

        self.client.force_authenticate(user=self.agent)
        list_res = self.client.get(self.document_url)
        ids = [item["id"] for item in self.get_response_items(list_res)]
        assert linked_doc.id in ids
        assert unlinked_doc.id not in ids

        # Can download linked student's document
        dl_res = self.client.get(f"{self.document_url}{linked_doc.id}/download/")
        assert dl_res.status_code == status.HTTP_200_OK
        dl_res.close()

        # Cannot verify or download unlinked student's document
        assert (
            self.client.patch(
                f"{self.document_url}{unlinked_doc.id}/verification/",
                {"verification_status": "VERIFIED"},
                format="json",
            ).status_code
            == status.HTTP_404_NOT_FOUND
        )
        assert (
            self.client.get(
                f"{self.document_url}{unlinked_doc.id}/download/",
            ).status_code
            == status.HTTP_404_NOT_FOUND
        )

        # Cannot upload, replace, or delete document files as agency (student only)
        assert (
            self.client.post(
                self.document_url,
                {
                    "student": self.other_student.id,
                    "document_category": "IDENTITY",
                    "document_name": "Unauthorized Upload",
                    "document_file": self.create_pdf_file(),
                },
                format="multipart",
            ).status_code
            == status.HTTP_403_FORBIDDEN
        )
        assert (
            self.client.post(
                self.document_url,
                {
                    "student": self.student.id,
                    "document_category": "IDENTITY",
                    "document_name": "Agency Uploaded Passport",
                    "document_file": self.create_pdf_file(),
                },
                format="multipart",
            ).status_code
            == status.HTTP_403_FORBIDDEN
        )
        assert (
            self.client.post(
                f"{self.document_url}upload-with-details/",
                {
                    "student": self.student.id,
                    "document_category": "IDENTITY",
                    "document_name": "Agency Upload With Details",
                    "document_file": self.create_pdf_file(),
                },
                format="multipart",
            ).status_code
            == status.HTTP_403_FORBIDDEN
        )
        assert (
            self.client.patch(
                f"{self.document_url}{linked_doc.id}/",
                {"document_file": self.create_pdf_file("replaced.pdf")},
                format="multipart",
            ).status_code
            == status.HTTP_403_FORBIDDEN
        )
        assert (
            self.client.delete(f"{self.document_url}{linked_doc.id}/").status_code
            == status.HTTP_403_FORBIDDEN
        )

        # Agency 1 rejects, Agency 2 verifies -> latest wins
        assert (
            self.client.patch(
                f"{self.document_url}{linked_doc.id}/verification/",
                {"verification_status": "REJECTED", "review_comments": "Blurry scan"},
                format="json",
            ).status_code
            == status.HTTP_200_OK
        )
        self.client.force_authenticate(user=self.agent_two)
        assert (
            self.client.patch(
                f"{self.document_url}{linked_doc.id}/verification/",
                {"verification_status": "VERIFIED", "review_comments": "Clear copy"},
                format="json",
            ).status_code
            == status.HTTP_200_OK
        )
        linked_doc.refresh_from_db()
        assert linked_doc.verification_status == Document.VerificationStatus.VERIFIED
        assert linked_doc.verified_by == self.agent_two
        assert linked_doc.verified_by_agency == self.agency_org_two

    def test_admin_has_no_document_access(self):
        doc = self.create_document(self.student, None, "Passport")
        self.client.force_authenticate(user=self.admin)
        assert (
            self.client.get(self.document_url).status_code == status.HTTP_403_FORBIDDEN
        )
        assert (
            self.client.patch(
                f"{self.document_url}{doc.id}/verification/",
                {"verification_status": "VERIFIED"},
                format="json",
            ).status_code
            == status.HTTP_403_FORBIDDEN
        )

    def test_university_can_read_attached_submitted_applicant_documents_only(self):
        attached_doc = self.create_document(
            self.student,
            self.application,
            "Attached Doc",
        )
        profile_doc = self.create_document(self.student, None, "Profile Doc")
        unsubmitted_other_doc = self.create_document(
            self.other_student,
            self.other_application,
            "Unsubmitted Other Student Doc",
        )

        self.client.force_authenticate(user=self.uni_user)
        draft_res = self.client.get(self.document_url)
        assert draft_res.status_code == status.HTTP_200_OK
        assert self.get_response_items(draft_res) == []

        self.application.application_status = "submitted"
        self.application.save(update_fields=["application_status"])

        list_res = self.client.get(self.document_url)
        ids = [item["id"] for item in self.get_response_items(list_res)]
        assert attached_doc.id in ids
        assert profile_doc.id not in ids
        assert unsubmitted_other_doc.id not in ids

        attached_dl = self.client.get(f"{self.document_url}{attached_doc.id}/download/")
        assert attached_dl.status_code == status.HTTP_200_OK
        assert (
            b"".join(attached_dl.streaming_content) == b"%PDF-1.4 test document content"
        )
        if getattr(attached_dl, "file_to_stream", None):
            attached_dl.file_to_stream.close()
        assert (
            self.client.get(
                f"{self.document_url}{profile_doc.id}/download/",
            ).status_code
            == status.HTTP_404_NOT_FOUND
        )

    def test_document_actions_blocked_when_attached_to_submitted_or_under_review_app(
        self,
    ):
        doc = self.create_document(self.student, self.application, "Verified Passport")
        doc.verification_status = Document.VerificationStatus.VERIFIED
        doc.save(update_fields=["verification_status"])

        extra_doc = self.create_document(self.student, None, "Verified Transcript")
        extra_doc.verification_status = Document.VerificationStatus.VERIFIED
        extra_doc.save(update_fields=["verification_status"])

        for locked_status in ("submitted", "under_review"):
            self.application.application_status = locked_status
            self.application.save(update_fields=["application_status"])

            self.client.force_authenticate(user=self.student_user)
            assert (
                self.client.patch(
                    f"{self.document_url}{doc.id}/",
                    {"document_file": self.create_pdf_file("new.pdf", b"%PDF-1.4 new")},
                    format="multipart",
                ).status_code
                == status.HTTP_400_BAD_REQUEST
            )
            assert (
                self.client.delete(f"{self.document_url}{doc.id}/").status_code
                == status.HTTP_400_BAD_REQUEST
            )
            assert (
                self.client.post(
                    f"{self.document_url}{doc.id}/attach/",
                    {"application": None},
                    format="json",
                ).status_code
                == status.HTTP_400_BAD_REQUEST
            )
            assert (
                self.client.post(
                    f"{self.document_url}{extra_doc.id}/attach/",
                    {"application": self.application.id},
                    format="json",
                ).status_code
                == status.HTTP_400_BAD_REQUEST
            )

            self.client.force_authenticate(user=self.agent)
            assert (
                self.client.patch(
                    f"{self.document_url}{doc.id}/verification/",
                    {
                        "verification_status": "REJECTED",
                        "review_comments": "Invalid scan",
                    },
                    format="json",
                ).status_code
                == status.HTTP_400_BAD_REQUEST
            )

    def test_student_can_upload_with_details_all_categories(self):
        passport_res = self.client.post(
            f"{self.document_url}upload-with-details/",
            {
                "document_category": "IDENTITY",
                "document_name": "Passport",
                "document_file": self.create_pdf_file("passport_with_details.pdf"),
                "details": json.dumps(
                    {
                        "document_type": "PASSPORT",
                        "issuing_country": "India",
                        "document_number": "P1234567",
                        "full_name_on_document": "Test Student",
                        "is_primary_identity_document": True,
                    },
                ),
            },
            format="multipart",
        )
        assert passport_res.status_code == status.HTTP_201_CREATED, passport_res.data
        assert StudentIdentity.objects.filter(
            student=self.student,
            document_number="P1234567",
        ).exists()

        english_res = self.client.post(
            f"{self.document_url}upload-with-details/",
            {
                "document_category": "ENGLISH_TEST",
                "document_name": "IELTS Certificate",
                "document_file": self.create_pdf_file("ielts.pdf"),
                "details": json.dumps(
                    {"english_test_type": "IELTS", "overall_score": "7.5"},
                ),
            },
            format="multipart",
        )
        assert english_res.status_code == status.HTTP_201_CREATED
        assert EnglishTest.objects.filter(
            student=self.student,
            english_test_type="IELTS",
        ).exists()

        edu_res = self.client.post(
            f"{self.document_url}upload-with-details/",
            {
                "document_category": "SECONDARY_EDUCATION",
                "document_name": "SSLC Certificate",
                "document_file": self.create_pdf_file("sslc.pdf"),
                "details": json.dumps(
                    {"school_name": "ABC School", "qualification_name": "SSLC"},
                ),
            },
            format="multipart",
        )
        assert edu_res.status_code == status.HTTP_201_CREATED
        assert EducationRecord.objects.filter(
            student=self.student,
            qualification_name="SSLC",
        ).exists()

        work_res = self.client.post(
            f"{self.document_url}upload-with-details/",
            {
                "document_category": "WORK_EXPERIENCE",
                "document_name": "Experience Letter",
                "document_file": self.create_pdf_file("work.pdf"),
                "details": json.dumps(
                    {"employer_company_name": "ABC Corp", "job_title": "Analyst"},
                ),
            },
            format="multipart",
        )
        assert work_res.status_code == status.HTTP_201_CREATED
        assert WorkExperience.objects.filter(
            student=self.student,
            employer_company_name="ABC Corp",
        ).exists()

    def test_database_prevents_two_primary_identity_documents_for_one_student(self):
        StudentIdentity.objects.create(
            student=self.student,
            document_type="PASSPORT",
            issuing_country="India",
            document_number="P5555555",
            is_primary_identity_document=True,
        )
        with pytest.raises(IntegrityError), transaction.atomic():
            StudentIdentity.objects.create(
                student=self.student,
                document_type="NATIONAL_ID",
                issuing_country="India",
                document_number="N5555555",
                is_primary_identity_document=True,
            )

    def test_upload_with_details_enforces_conditional_and_format_validations(self):
        # Passport requires issuing_country
        missing_country = self.client.post(
            f"{self.document_url}upload-with-details/",
            {
                "document_category": "IDENTITY",
                "document_name": "Passport",
                "document_file": self.create_pdf_file("p1.pdf"),
                "details": json.dumps(
                    {"document_type": "PASSPORT", "document_number": "P0001"},
                ),
            },
            format="multipart",
        )
        assert missing_country.status_code == status.HTTP_400_BAD_REQUEST
        assert "issuing_country" in missing_country.data

        # Negative English score rejected
        bad_score = self.client.post(
            f"{self.document_url}upload-with-details/",
            {
                "document_category": "ENGLISH_TEST",
                "document_name": "IELTS",
                "document_file": self.create_pdf_file("e1.pdf"),
                "details": json.dumps(
                    {"english_test_type": "IELTS", "overall_score": "-1"},
                ),
            },
            format="multipart",
        )
        assert bad_score.status_code == status.HTTP_400_BAD_REQUEST
        assert "overall_score" in bad_score.data

        # Secondary education requires school_name & qualification_name
        bad_edu = self.client.post(
            f"{self.document_url}upload-with-details/",
            {
                "document_category": "SECONDARY_EDUCATION",
                "document_name": "High School",
                "document_file": self.create_pdf_file("ed1.pdf"),
                "details": json.dumps({"country_of_study": "India"}),
            },
            format="multipart",
        )
        assert bad_edu.status_code == status.HTTP_400_BAD_REQUEST
        assert "school_name" in bad_edu.data

        # Work experience rejects end_date < start_date and clears end_date
        bad_work = self.client.post(
            f"{self.document_url}upload-with-details/",
            {
                "document_category": "WORK_EXPERIENCE",
                "document_name": "Work Letter",
                "document_file": self.create_pdf_file("w1.pdf"),
                "details": json.dumps(
                    {
                        "employer_company_name": "Acme",
                        "job_title": "Engineer",
                        "start_date": "2024-05-01",
                        "end_date": "2023-01-01",
                    },
                ),
            },
            format="multipart",
        )
        assert bad_work.status_code == status.HTTP_400_BAD_REQUEST
        assert "end_date" in bad_work.data

        ok_current_work = self.client.post(
            f"{self.document_url}upload-with-details/",
            {
                "document_category": "WORK_EXPERIENCE",
                "document_name": "Current Job",
                "document_file": self.create_pdf_file("w2.pdf"),
                "details": json.dumps(
                    {
                        "employer_company_name": "Acme",
                        "job_title": "Engineer",
                        "start_date": "2024-05-01",
                        "end_date": "2023-01-01",
                        "currently_employed": True,
                    },
                ),
            },
            format="multipart",
        )
        assert ok_current_work.status_code == status.HTTP_201_CREATED

    def test_first_identity_upload_auto_marks_primary_and_inline_preview_works(self):
        first_res = self.client.post(
            f"{self.document_url}upload-with-details/",
            {
                "document_category": "IDENTITY",
                "document_name": "First Passport",
                "document_file": self.create_pdf_file("first_passport.pdf"),
                "details": json.dumps(
                    {
                        "document_type": "PASSPORT",
                        "issuing_country": "India",
                        "document_number": "AUTO001",
                    },
                ),
            },
            format="multipart",
        )
        assert first_res.status_code == status.HTTP_201_CREATED
        first_identity = StudentIdentity.objects.get(
            student=self.student,
            document_number="AUTO001",
        )
        assert first_identity.is_primary_identity_document

        second_res = self.client.post(
            f"{self.document_url}upload-with-details/",
            {
                "document_category": "IDENTITY",
                "document_name": "Second ID",
                "document_file": self.create_pdf_file("national_id.pdf"),
                "details": json.dumps(
                    {
                        "document_type": "NATIONAL_ID",
                        "issuing_country": "India",
                        "document_number": "SEC002",
                    },
                ),
            },
            format="multipart",
        )
        assert second_res.status_code == status.HTTP_201_CREATED
        second_identity = StudentIdentity.objects.get(
            student=self.student,
            document_number="SEC002",
        )
        assert not second_identity.is_primary_identity_document

        doc_id = first_res.data["id"]
        preview_res = self.client.get(f"{self.document_url}{doc_id}/download/?inline=1")
        assert preview_res.status_code == status.HTTP_200_OK
        assert preview_res.headers["Content-Disposition"].startswith("inline")
        assert preview_res.headers["X-Frame-Options"] == "SAMEORIGIN"
        assert preview_res.getvalue().startswith(b"%PDF")

        download_res = self.client.get(f"{self.document_url}{doc_id}/download/")
        assert download_res.status_code == status.HTTP_200_OK
        assert download_res.headers["Content-Disposition"].startswith("attachment")
        assert download_res.getvalue().startswith(b"%PDF")

    def test_unified_education_category_supports_all_education_levels(self):
        missing_level = self.client.post(
            f"{self.document_url}upload-with-details/",
            {
                "document_category": "EDUCATION",
                "document_name": "Missing Level Cert",
                "document_file": self.create_pdf_file("edu_missing.pdf"),
                "details": json.dumps(
                    {"institution_name": "State Univ", "qualification_name": "BSc"},
                ),
            },
            format="multipart",
        )
        assert missing_level.status_code == status.HTTP_400_BAD_REQUEST

        ug_res = self.client.post(
            f"{self.document_url}upload-with-details/",
            {
                "document_category": "EDUCATION",
                "document_name": "BSc Degree",
                "document_file": self.create_pdf_file("bsc.pdf"),
                "details": json.dumps(
                    {
                        "education_level": "UNDERGRADUATE",
                        "institution_name": "State University",
                        "qualification_name": "BSc Computer Science",
                    },
                ),
            },
            format="multipart",
        )
        assert ug_res.status_code == status.HTTP_201_CREATED, ug_res.data
        assert EducationRecord.objects.filter(
            student=self.student,
            education_level=EducationRecord.EducationLevel.UNDERGRADUATE,
            institution_name="State University",
        ).exists()

        sec_res = self.client.post(
            f"{self.document_url}upload-with-details/",
            {
                "document_category": "EDUCATION",
                "document_name": "High School Certificate",
                "document_file": self.create_pdf_file("hsc.pdf"),
                "details": json.dumps(
                    {
                        "education_level": "SECONDARY",
                        "school_name": "Central High School",
                        "qualification_name": "Grade 12",
                    },
                ),
            },
            format="multipart",
        )
        assert sec_res.status_code == status.HTTP_201_CREATED, sec_res.data
        assert EducationRecord.objects.filter(
            student=self.student,
            education_level=EducationRecord.EducationLevel.SECONDARY,
            school_name="Central High School",
        ).exists()
