from django.test import TestCase


class CsrfTokenEndpointTests(TestCase):
    def test_returns_token_even_when_csrf_cookie_is_http_only(self):
        response = self.client.get("/api/csrf/")

        self.assertEqual(response.status_code, 200)
        self.assertTrue(response.json()["csrfToken"])
        self.assertTrue(response.cookies["csrftoken"]["httponly"])
