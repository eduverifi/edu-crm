from django.urls import path

from .views import university_dashboard_view
from .views import university_login_view
from .views import university_logout_view
from .views import university_profile_view

app_name = "universities"

urlpatterns = [
    path(
        "login/",
        university_login_view,
        name="login",
    ),
    path(
        "dashboard/",
        university_dashboard_view,
        name="dashboard",
    ),
    path(
        "logout/",
        university_logout_view,
        name="logout",
    ),
    path(
        "profile/",
        university_profile_view,
        name="profile",
    ),
]
