import pytest
from django.test import Client
from rest_framework import status
from rest_framework.test import APIClient

from educonnect.departments.models import Department
from educonnect.universities.models import University
from educonnect.users.models import User

pytestmark = pytest.mark.django_db


def create_university(email, name):
    user = User.objects.create_user(
        email=email,
        name=name,
        role=User.Role.UNIVERSITY,
    )
    university = University.objects.create(
        user=user,
        name=name,
        status=University.Status.ACTIVE,
    )
    return user, university


def test_university_can_create_list_update_and_change_department_status():
    user, university = create_university("first@example.com", "First")
    _, other_university = create_university("second@example.com", "Second")
    client = APIClient()
    client.force_authenticate(user=user)

    response = client.post(
        "/api/departments/",
        {
            "name": "Engineering",
            "code": "ENG",
            "description": "Programs",
            "university": other_university.pk,
        },
        format="json",
    )

    assert response.status_code == status.HTTP_201_CREATED
    department_id = response.data["id"]
    assert response.data["university"] == university.pk
    assert response.data["status"] == Department.Status.ACTIVE

    response = client.get("/api/departments/")
    assert response.status_code == status.HTTP_200_OK
    assert [item["id"] for item in response.data] == [department_id]

    response = client.get(f"/api/departments/{department_id}/")
    assert response.status_code == status.HTTP_200_OK
    assert response.data["id"] == department_id

    response = client.patch(
        f"/api/departments/{department_id}/",
        {"description": "Updated"},
        format="json",
    )
    assert response.status_code == status.HTTP_200_OK
    assert response.data["description"] == "Updated"

    response = client.patch(
        f"/api/departments/{department_id}/status/",
        {"status": Department.Status.INACTIVE},
        format="json",
    )
    assert response.status_code == status.HTTP_200_OK
    assert response.data["status"] == Department.Status.INACTIVE

    response = client.patch(
        f"/api/departments/{department_id}/status/",
        {"status": Department.Status.ACTIVE},
        format="json",
    )
    assert response.status_code == status.HTTP_200_OK
    assert response.data["status"] == Department.Status.ACTIVE


def test_department_names_and_codes_are_unique_per_university_case_insensitively():
    user, _ = create_university("first@example.com", "First")
    client = APIClient()
    client.force_authenticate(user=user)
    Department.objects.create(
        university=user.university_profile,
        name="Engineering",
        code="ENG",
    )

    duplicate_name = client.post(
        "/api/departments/",
        {"name": "engineering", "code": "SCI"},
        format="json",
    )
    duplicate_code = client.post(
        "/api/departments/",
        {"name": "Science", "code": "eng"},
        format="json",
    )

    assert duplicate_name.status_code == status.HTTP_400_BAD_REQUEST
    assert "name" in duplicate_name.data
    assert duplicate_code.status_code == status.HTTP_400_BAD_REQUEST
    assert "code" in duplicate_code.data


def test_university_cannot_access_another_university_department():
    first_user, _ = create_university("first@example.com", "First")
    _, other_university = create_university("second@example.com", "Second")
    department = Department.objects.create(
        university=other_university,
        name="Medicine",
        code="MED",
    )
    client = APIClient()
    client.force_authenticate(user=first_user)

    response = client.get(f"/api/departments/{department.pk}/")
    assert response.status_code == status.HTTP_404_NOT_FOUND

    response = client.patch(
        f"/api/departments/{department.pk}/",
        {"name": "Modified"},
        format="json",
    )
    assert response.status_code == status.HTTP_404_NOT_FOUND

    response = client.patch(
        f"/api/departments/{department.pk}/status/",
        {"status": Department.Status.INACTIVE},
        format="json",
    )
    assert response.status_code == status.HTTP_404_NOT_FOUND


def test_existing_department_pages_still_work():
    user, _ = create_university("first@example.com", "First")
    client = Client()
    client.force_login(user)

    assert (
        client.get("/legacy/university/departments/").status_code == status.HTTP_200_OK
    )
    assert (
        client.get("/legacy/university/departments/add/").status_code
        == status.HTTP_200_OK
    )


def test_department_rejects_whitespace_name_and_code():
    user, _ = create_university("ws@example.com", "Whitespace Uni")
    client = APIClient()
    client.force_authenticate(user=user)

    res = client.post(
        "/api/departments/",
        {"name": "   ", "code": "   "},
        format="json",
    )
    assert res.status_code == status.HTTP_400_BAD_REQUEST
    assert "name" in res.data
    assert "code" in res.data
