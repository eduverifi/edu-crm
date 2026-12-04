from django.urls import path

from .api_views import DepartmentDetailAPIView
from .api_views import DepartmentListCreateAPIView
from .api_views import DepartmentStatusAPIView

urlpatterns = [
    path(
        "",
        DepartmentListCreateAPIView.as_view(),
        name="list-create",
    ),
    path(
        "<int:pk>/",
        DepartmentDetailAPIView.as_view(),
        name="detail",
    ),
    path(
        "<int:pk>/status/",
        DepartmentStatusAPIView.as_view(),
        name="status",
    ),
]
