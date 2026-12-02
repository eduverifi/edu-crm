
from django.core.exceptions import ValidationError
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import TestCase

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
