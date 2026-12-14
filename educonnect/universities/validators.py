import re
from pathlib import Path

from django.core.exceptions import ValidationError
from django.core.validators import FileExtensionValidator
from django.utils import timezone
from PIL import Image
from PIL import UnidentifiedImageError

MAX_IMAGE_FILE_SIZE = 5 * 1024 * 1024  # 5 MB
MAX_DOCUMENT_FILE_SIZE = 10 * 1024 * 1024  # 10 MB
MAX_CAMPUS_IMAGES = 12
MIN_ESTABLISHED_YEAR = 1000

ALLOWED_IMAGE_EXTENSIONS = ["jpg", "jpeg", "png"]
ALLOWED_PDF_EXTENSIONS = ["pdf"]
ALLOWED_ACCREDITATION_EXTENSIONS = ["pdf", "jpg", "jpeg", "png"]

PHONE_PATTERN = re.compile(r"^[0-9+\-\s()]{7,30}$")

image_extension_validator = FileExtensionValidator(
    allowed_extensions=ALLOWED_IMAGE_EXTENSIONS,
)
pdf_extension_validator = FileExtensionValidator(
    allowed_extensions=ALLOWED_PDF_EXTENSIONS,
)
accreditation_extension_validator = FileExtensionValidator(
    allowed_extensions=ALLOWED_ACCREDITATION_EXTENSIONS,
)


def validate_established_year(value):
    current_year = timezone.now().year
    if value < MIN_ESTABLISHED_YEAR or value > current_year:
        msg = (
            f"Established year must be between "
            f"{MIN_ESTABLISHED_YEAR} and {current_year}."
        )
        raise ValidationError(msg)


def validate_phone_format(value):
    cleaned = (value or "").strip()
    if cleaned and not PHONE_PATTERN.match(cleaned):
        msg = (
            "Enter a valid phone number "
            "(7 to 30 digits or +, -, spaces, parentheses)."
        )
        raise ValidationError(msg)


def _validate_file_size(file, max_size, label):
    if file.size > max_size:
        max_mb = max_size // (1024 * 1024)
        msg = f"{label} file size cannot exceed {max_mb} MB."
        raise ValidationError(msg)


def _validate_pdf_header(file):
    pos = file.tell()
    try:
        file.seek(0)
        header = file.read(5)
    finally:
        file.seek(pos)

    if header != b"%PDF-":
        msg = "Uploaded PDF file is invalid or corrupted."
        raise ValidationError(msg)


def _validate_image_content(file):
    pos = file.tell()
    try:
        file.seek(0)
        with Image.open(file) as img:
            img.verify()
    except (UnidentifiedImageError, OSError, ValueError) as exc:
        msg = "Uploaded image file is invalid or corrupted."
        raise ValidationError(msg) from exc
    finally:
        file.seek(pos)


def validate_university_image(file):
    image_extension_validator(file)
    _validate_file_size(file, MAX_IMAGE_FILE_SIZE, "Image")
    _validate_image_content(file)


def validate_university_brochure(file):
    pdf_extension_validator(file)
    _validate_file_size(file, MAX_DOCUMENT_FILE_SIZE, "Brochure")
    _validate_pdf_header(file)


def validate_accreditation_certificate(file):
    accreditation_extension_validator(file)
    _validate_file_size(file, MAX_DOCUMENT_FILE_SIZE, "Accreditation certificate")
    extension = Path(file.name).suffix.lower().lstrip(".")
    if extension == "pdf":
        _validate_pdf_header(file)
    else:
        _validate_image_content(file)
