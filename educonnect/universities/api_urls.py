from django.urls import path

from .admin_views import AdminCreateUniversityAPIView
from .api_views import UniversityProfileAPIView

urlpatterns = [
    path(
        "",
        AdminCreateUniversityAPIView.as_view(),
        name="admin-create",
    ),
    path(
        "profile/",
        UniversityProfileAPIView.as_view(),
        name="profile",
    ),
]
