from http import HTTPStatus

import pytest
from allauth.account.models import EmailAddress
from django.core import mail
from django.test import Client
from django.urls import reverse

from educonnect.students.models import Student
from educonnect.users.models import User

pytestmark = pytest.mark.django_db


class TestAuthApi:
    def setup_method(self):
        self.client = Client(enforce_csrf_checks=True)
        response = self.client.get(reverse("csrf-token"))
        self.csrf_token = response.json()["csrfToken"]

    def post_json(self, url_name, payload):
        self.csrf_token = self.client.get(reverse("csrf-token")).json()["csrfToken"]
        return self.client.post(
            reverse(url_name),
            data=payload,
            content_type="application/json",
            HTTP_X_CSRFTOKEN=self.csrf_token,
        )

    def test_signup_creates_student_profile_and_sends_verification_email(self):
        response = self.post_json(
            "auth-signup",
            {
                "first_name": "Asha",
                "last_name": "Sharma",
                "email": "asha@example.com",
                "password1": "Strong-test-password-938!",
                "password2": "Strong-test-password-938!",
                "role": User.Role.ADMIN,
            },
        )

        assert response.status_code == HTTPStatus.CREATED
        user = User.objects.get(email="asha@example.com")
        profile = Student.objects.get(user=user)
        assert user.role == User.Role.STUDENT
        assert user.name == "Asha Sharma"
        assert profile.first_name == "Asha"
        assert profile.email_address == user.email
        assert not self.client.session.get("_auth_user_id")
        assert len(mail.outbox) == 1
        assert response.json()["verification_required"] is True

    def test_signup_returns_field_errors_for_invalid_form(self):
        response = self.post_json(
            "auth-signup",
            {
                "first_name": "",
                "email": "not-an-email",
                "password1": "Strong-test-password-938!",
                "password2": "Strong-test-password-939!",
            },
        )

        assert response.status_code == HTTPStatus.BAD_REQUEST
        assert "first_name" in response.json()["errors"]
        assert "email" in response.json()["errors"]
        assert "password2" in response.json()["errors"]
        assert User.objects.count() == 0

    def test_login_requires_csrf(self):
        response = self.client.post(
            reverse("auth-login"),
            data={"email": "asha@example.com", "password": "password"},
            content_type="application/json",
        )

        assert response.status_code == HTTPStatus.FORBIDDEN

    def test_login_rejects_unverified_email(self):
        user = User.objects.create_user(
            email="asha@example.com",
            password="Strong-test-password-938!",
        )
        EmailAddress.objects.create(
            user=user,
            email=user.email,
            primary=True,
            verified=False,
        )

        response = self.post_json(
            "auth-login",
            {"email": user.email, "password": "Strong-test-password-938!"},
        )

        assert response.status_code == HTTPStatus.FORBIDDEN
        assert response.json()["verification_required"] is True
        assert not self.client.session.get("_auth_user_id")

    def test_login_rejects_invalid_password(self):
        user = User.objects.create_user(
            email="asha@example.com",
            password="Strong-test-password-938!",
        )
        EmailAddress.objects.create(
            user=user,
            email=user.email,
            primary=True,
            verified=True,
        )

        response = self.post_json(
            "auth-login",
            {"email": user.email, "password": "incorrect-password"},
        )

        assert response.status_code == HTTPStatus.BAD_REQUEST
        assert not self.client.session.get("_auth_user_id")

    def test_verified_user_can_login_get_session_and_logout(self):
        user = User.objects.create_user(
            email="asha@example.com",
            password="Strong-test-password-938!",
            role=User.Role.STUDENT,
            name="Asha Sharma",
        )
        EmailAddress.objects.create(
            user=user,
            email=user.email,
            primary=True,
            verified=True,
        )

        login_response = self.post_json(
            "auth-login",
            {"email": user.email, "password": "Strong-test-password-938!"},
        )
        assert login_response.status_code == HTTPStatus.OK

        session_response = self.client.get(reverse("auth-session"))
        assert session_response.json() == {
            "authenticated": True,
            "user": {
                "id": user.pk,
                "email": user.email,
                "name": "Asha Sharma",
                "role": User.Role.STUDENT,
            },
        }

        logout_response = self.post_json("auth-logout", {})
        assert logout_response.status_code == HTTPStatus.OK
        assert self.client.get(reverse("auth-session")).json() == {
            "authenticated": False,
        }
