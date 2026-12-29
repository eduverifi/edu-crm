from http import HTTPStatus

from django.test import TestCase


class CsrfTokenEndpointTests(TestCase):
    def test_returns_token_even_when_csrf_cookie_is_http_only(self):
        response = self.client.get("/api/csrf/")

        assert response.status_code == HTTPStatus.OK
        assert response.json()["csrfToken"]
        assert response.cookies["csrftoken"]["httponly"]
