import pytest
from django.test import Client
from rest_framework import status
from rest_framework.test import APIClient

from educonnect.users.models import User

from .models import University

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


def test_university_can_retrieve_and_update_own_profile():
    user, university = create_university("first@example.com", "First")
    _, other_university = create_university("second@example.com", "Second")
    client = APIClient()
    client.force_authenticate(user=user)

    response = client.get("/api/universities/profile/")

    assert response.status_code == status.HTTP_200_OK
    assert response.data["id"] == university.pk
    assert response.data["name"] == "First"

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
    assert university.status == University.Status.PENDING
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

    assert client.get("/university/login/").status_code == status.HTTP_200_OK

    client.force_login(user)
    assert client.get("/university/dashboard/").status_code == status.HTTP_200_OK
    assert client.get("/university/profile/").status_code == status.HTTP_200_OK
