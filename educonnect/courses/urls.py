from django.urls import path

from .views import CourseDetailAPIView
from .views import CourseListCreateAPIView
from .views import CourseToggleStatusAPIView

app_name = "courses"

urlpatterns = [
    path(
        "",
        CourseListCreateAPIView.as_view(),
        name="list_create",
    ),
    path(
        "<int:course_id>/",
        CourseDetailAPIView.as_view(),
        name="detail",
    ),
    path(
        "<int:course_id>/toggle-status/",
        CourseToggleStatusAPIView.as_view(),
        name="toggle_status",
    ),
]
