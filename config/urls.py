from django.conf import settings
from django.conf.urls.static import static
from django.contrib import admin
from django.middleware.csrf import get_token
from django.urls import include
from django.urls import path
from django.views import defaults as default_views
from django.views.generic import TemplateView
from rest_framework.decorators import api_view
from rest_framework.decorators import permission_classes
from rest_framework.permissions import AllowAny
from rest_framework.response import Response

from educonnect.users.api_views import auth_login
from educonnect.users.api_views import auth_logout
from educonnect.users.api_views import auth_session
from educonnect.users.api_views import auth_signup


@api_view(["GET"])
@permission_classes([AllowAny])
def csrf_token(request):
    return Response({"csrfToken": get_token(request)})

urlpatterns = [
    path("", TemplateView.as_view(template_name="pages/home.html"), name="home"),
    path(
        "about/",
        TemplateView.as_view(template_name="pages/about.html"),
        name="about",
    ),
    # Django Admin, use {% url 'admin:index' %}
    path(settings.ADMIN_URL, admin.site.urls),
    # User management
    # path("users/", include("educonnect.users.urls", namespace="users")),
    # path("accounts/", include("allauth.urls")),

    # User management
    # User management
    path("users/", include("educonnect.users.urls", namespace="users")),
    path("accounts/", include("allauth.urls")),
    path("api/csrf/", csrf_token, name="csrf-token"),
    path("api/auth/session/", auth_session, name="auth-session"),
    path("api/auth/login/", auth_login, name="auth-login"),
    path("api/auth/signup/", auth_signup, name="auth-signup"),
    path("api/auth/logout/", auth_logout, name="auth-logout"),
    # Department management
    path(
        "university/departments/",
        include("educonnect.departments.urls", namespace="departments"),

    ),
    path(
        "api/universities/",
        include(
            ("educonnect.universities.api_urls", "universities_api"),
            namespace="universities_api",
        ),
    ),
    path(
        "api/departments/",
        include(
            ("educonnect.departments.api_urls", "departments_api"),
            namespace="departments_api",
        ),
    ),
    path("api/courses/", include("educonnect.courses.urls")),
    path(
    "university/courses/",
    include("educonnect.courses.page_urls"),
),

    # University management
    path(
        "university/",
        include("educonnect.universities.urls", namespace="universities"),
    ),
    path("api/", include("educonnect.students.urls")),
    path("api/applications/", include("applications.urls")),
    path("api/documents/", include("educonnect.documents.urls")),
    # Your stuff: custom urls includes go here
    # ...
    # Media files
    *static(settings.MEDIA_URL, document_root=settings.MEDIA_ROOT),
]


if settings.DEBUG:
    # This allows the error pages to be debugged during development, just visit
    # these url in browser to see how these error pages look like.
    urlpatterns += [
        path(
            "400/",
            default_views.bad_request,
            kwargs={"exception": Exception("Bad Request!")},
        ),
        path(
            "403/",
            default_views.permission_denied,
            kwargs={"exception": Exception("Permission Denied")},
        ),
        path(
            "404/",
            default_views.page_not_found,
            kwargs={"exception": Exception("Page not Found")},
        ),
        path("500/", default_views.server_error),
    ]
    if "debug_toolbar" in settings.INSTALLED_APPS:
        import debug_toolbar

        urlpatterns = [
            path("__debug__/", include(debug_toolbar.urls)),
            *urlpatterns,
        ]
