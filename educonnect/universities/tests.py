from io import BytesIO

import pytest
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import Client
from django.test import override_settings
from PIL import Image
from rest_framework import status
from rest_framework.test import APIClient

from educonnect.users.models import User

from .models import University
from .models import UniversityCampusImage

pytestmark = pytest.mark.django_db

VALID_PDF_BYTES = (
    b"%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\ntrailer\n<<>>\n%%EOF"
)
TEST_ESTABLISHED_YEAR = 1965
EXPECTED_INITIAL_CAMPUS_COUNT = 2
TEST_UNI_SECRET = "University!Pass2026"  # noqa: S105


def make_image_file(name="sample.png", fmt="PNG", color="green"):
    buffer = BytesIO()
    Image.new("RGB", (40, 40), color=color).save(buffer, format=fmt)
    content_type = "image/jpeg" if fmt.upper() == "JPEG" else "image/png"
    return SimpleUploadedFile(name, buffer.getvalue(), content_type=content_type)


def make_pdf_file(name="document.pdf"):
    return SimpleUploadedFile(name, VALID_PDF_BYTES, content_type="application/pdf")


def create_university(
    email,
    name,
    password=TEST_UNI_SECRET,
    uni_status=University.Status.ACTIVE,
):
    user = User.objects.create_user(
        email=email,
        password=password,
        name=name,
        role=User.Role.UNIVERSITY,
    )
    university = University.objects.create(
        user=user,
        name=name,
        status=uni_status,
    )
    return user, university


def test_university_can_retrieve_and_update_own_profile():
    user, university = create_university("first@example.com", "First")
    _, other_university = create_university("second@example.com", "Second")
    client = APIClient()
    client.force_authenticate(user=user)

    response = client.get("/api/universities/profile/")

    assert response.status_code == status.HTTP_200_OK
    assert response.data["id"] == university.pk
    assert response.data["name"] == "First"
    assert "institution_type" in response.data
    assert "admissions_email" in response.data
    assert "accreditation_body" in response.data
    assert "campus_images" in response.data
    assert "profile_completion" in response.data
    assert "user" not in response.data
    assert "password" not in response.data

    response = client.patch(
        "/api/universities/profile/",
        {"city": "Wellington", "status": University.Status.SUSPENDED},
        format="json",
    )

    assert response.status_code == status.HTTP_200_OK
    assert response.data["city"] == "Wellington"
    assert response.data["status"] == University.Status.ACTIVE
    university.refresh_from_db()
    other_university.refresh_from_db()
    assert university.city == "Wellington"
    assert other_university.city == ""


def test_university_can_update_all_sections_without_changing_login_credentials():
    login_email = "auth-uni@example.com"
    secret = TEST_UNI_SECRET
    user, university = create_university(
        login_email,
        "Original Uni",
        password=secret,
    )
    client = APIClient()
    client.force_authenticate(user=user)

    payload = {
        "name": "Apex State University",
        "institution_type": University.InstitutionType.PUBLIC_UNIVERSITY,
        "established_year": TEST_ESTABLISHED_YEAR,
        "registration_number": "REG-9981",
        "description": "Leading public research university.",
        "website": "https://apex.example.edu",
        "official_email": "info@apex.example.edu",
        "admissions_email": "admissions@apex.example.edu",
        "phone_number": "+1 555 010 2000",
        "admissions_contact_person": "Dr. Maya Lin",
        "admissions_contact_number": "+1 555 010 3000",
        "country": "United States",
        "state": "California",
        "city": "Berkeley",
        "address_line_1": "100 University Ave",
        "address_line_2": "Admin Wing",
        "postal_code": "94720",
        "accreditation_body": "WASC",
        "accreditation_grade": "A+",
        "accreditation_reference_number": "ACC-2026-44",
        "status": University.Status.PENDING,
    }

    response = client.put("/api/universities/profile/", payload, format="json")

    assert response.status_code == status.HTTP_200_OK
    assert response.data["name"] == "Apex State University"
    assert response.data["institution_type"] == "Public University"
    assert response.data["established_year"] == TEST_ESTABLISHED_YEAR
    assert response.data["admissions_email"] == "admissions@apex.example.edu"
    assert response.data["admissions_contact_person"] == "Dr. Maya Lin"
    assert response.data["accreditation_body"] == "WASC"
    assert response.data["status"] == University.Status.ACTIVE

    user.refresh_from_db()
    university.refresh_from_db()
    assert user.email == login_email
    assert university.official_email == "info@apex.example.edu"
    assert university.status == University.Status.ACTIVE

    # Existing login credentials still work and official_email cannot be used to log in
    web_client = Client()
    assert web_client.login(username=login_email, password=secret) is True
    assert (
        web_client.login(username="info@apex.example.edu", password=secret) is False
    )


def test_university_media_and_document_uploads_and_removals(tmp_path):
    with override_settings(MEDIA_ROOT=str(tmp_path)):
        user, _ = create_university("media-uni@example.com", "Media Uni")
        _, other_university = create_university("other-media@example.com", "Other Uni")
        other_img = UniversityCampusImage.objects.create(
            university=other_university,
            image=make_image_file("other.png"),
        )

        client = APIClient()
        client.force_authenticate(user=user)

        response = client.patch(
            "/api/universities/profile/",
            {
                "logo": make_image_file("logo.png"),
                "accreditation_certificate": make_pdf_file("cert.pdf"),
                "brochure": make_pdf_file("brochure.pdf"),
                "campus_images_upload": [
                    make_image_file("campus1.png"),
                    make_image_file("campus2.jpg", fmt="JPEG"),
                ],
            },
            format="multipart",
        )

        assert response.status_code == status.HTTP_200_OK
        assert response.data["logo"]
        assert response.data["accreditation_certificate"]
        assert response.data["brochure"]
        assert len(response.data["campus_images"]) == EXPECTED_INITIAL_CAMPUS_COUNT
        assert response.data["profile_completion"]["percentage"] > 0

        first_campus_id = response.data["campus_images"][0]["id"]

        # Remove one campus image, ignore other university's image ID, and remove logo
        remove_response = client.patch(
            "/api/universities/profile/",
            {
                "remove_logo": "true",
                "remove_campus_image_ids": [first_campus_id, other_img.id],
            },
            format="multipart",
        )

        assert remove_response.status_code == status.HTTP_200_OK
        assert remove_response.data["logo"] is None
        assert len(remove_response.data["campus_images"]) == 1
        assert UniversityCampusImage.objects.filter(pk=other_img.id).exists()

        # Upload JPG accreditation certificate
        cert_img_response = client.patch(
            "/api/universities/profile/",
            {"accreditation_certificate": make_image_file("cert.jpg", fmt="JPEG")},
            format="multipart",
        )
        assert cert_img_response.status_code == status.HTTP_200_OK
        assert cert_img_response.data["accreditation_certificate"]


def test_university_profile_validation_rejects_bad_files_and_fields(tmp_path):
    with override_settings(MEDIA_ROOT=str(tmp_path)):
        user, _ = create_university("validate@example.com", "Validate Uni")
        client = APIClient()
        client.force_authenticate(user=user)

        # Fake PDF content
        fake_pdf = SimpleUploadedFile(
            "fake.pdf",
            b"not really a pdf file",
            content_type="application/pdf",
        )
        resp_pdf = client.patch(
            "/api/universities/profile/",
            {"brochure": fake_pdf},
            format="multipart",
        )
        assert resp_pdf.status_code == status.HTTP_400_BAD_REQUEST
        assert "brochure" in resp_pdf.data

        # Disallowed extension for logo
        bad_logo = SimpleUploadedFile(
            "logo.txt",
            b"plain text",
            content_type="text/plain",
        )
        resp_logo = client.patch(
            "/api/universities/profile/",
            {"logo": bad_logo},
            format="multipart",
        )
        assert resp_logo.status_code == status.HTTP_400_BAD_REQUEST
        assert "logo" in resp_logo.data

        # Oversized image (> 5 MB)
        oversized_png = SimpleUploadedFile(
            "huge.png",
            b"\x89PNG\r\n\x1a\n" + (b"0" * (5 * 1024 * 1024 + 10)),
            content_type="image/png",
        )
        resp_big = client.patch(
            "/api/universities/profile/",
            {"logo": oversized_png},
            format="multipart",
        )
        assert resp_big.status_code == status.HTTP_400_BAD_REQUEST
        assert "logo" in resp_big.data

        # Invalid year, institution type, email, and phone
        resp_fields = client.patch(
            "/api/universities/profile/",
            {
                "established_year": 800,
                "institution_type": "Invalid Type",
                "admissions_email": "not-an-email",
                "admissions_contact_number": "abc",
            },
            format="json",
        )
        assert resp_fields.status_code == status.HTTP_400_BAD_REQUEST
        assert "established_year" in resp_fields.data
        assert "institution_type" in resp_fields.data
        assert "admissions_email" in resp_fields.data
        assert "admissions_contact_number" in resp_fields.data


def test_university_profile_permissions_and_isolation():
    profile_url = "/api/universities/profile/"

    # Unauthenticated access blocked
    anon_client = APIClient()
    assert anon_client.get(profile_url).status_code == status.HTTP_403_FORBIDDEN

    # Student user blocked
    student_user = User.objects.create_user(
        email="student@example.com",
        name="Student",
        role=User.Role.STUDENT,
    )
    student_client = APIClient()
    student_client.force_authenticate(user=student_user)
    assert student_client.get(profile_url).status_code == status.HTTP_403_FORBIDDEN

    # Pending university blocked
    pending_user, _ = create_university(
        "pending@example.com",
        "Pending Uni",
        uni_status=University.Status.PENDING,
    )
    pending_client = APIClient()
    pending_client.force_authenticate(user=pending_user)
    assert pending_client.get(profile_url).status_code == status.HTTP_403_FORBIDDEN


def test_admin_can_create_university_through_api():
    admin = User.objects.create_user(
        email="admin@example.com",
        name="Admin",
        role=User.Role.ADMIN,
    )
    client = APIClient()
    client.force_authenticate(user=admin)

    response = client.post(
        "/api/universities/",
        {
            "name": "New University",
            "user_name": "University User",
            "user_email": "university@example.com",
            "user_password": "University!Setup2026",
        },
        format="json",
    )

    assert response.status_code == status.HTTP_201_CREATED
    university = University.objects.get(pk=response.data["id"])
    assert university.name == "New University"
    assert university.status == University.Status.ACTIVE
    assert university.user.is_active is True
    assert university.user.role == User.Role.UNIVERSITY


def test_university_user_cannot_create_university_through_admin_api():
    user, _ = create_university("first@example.com", "First")
    client = APIClient()
    client.force_authenticate(user=user)

    response = client.post(
        "/api/universities/",
        {
            "name": "New University",
            "user_name": "University User",
            "user_email": "new-university@example.com",
            "user_password": "University!Setup2026",
        },
        format="json",
    )

    assert response.status_code == status.HTTP_403_FORBIDDEN


def test_existing_university_login_dashboard_and_profile_pages_still_work():
    user, _ = create_university("first@example.com", "First")
    client = Client()

    assert client.get("/legacy/university/login/").status_code == status.HTTP_200_OK

    client.force_login(user)
    assert client.get("/legacy/university/dashboard/").status_code == status.HTTP_200_OK
    assert client.get("/legacy/university/profile/").status_code == status.HTTP_200_OK
