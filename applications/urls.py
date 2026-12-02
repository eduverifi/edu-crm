from django.urls import path

from .views import (
    ApplicationListCreateAPIView,
    ApplicationStatusUpdateAPIView,
    ApplicationStatusHistoryListAPIView,
)

urlpatterns = [
    path(
        "<int:pk>/status/",
        ApplicationStatusUpdateAPIView.as_view(),
        name="application-status-update",
    ),
    path(
        "<int:pk>/history/",
        ApplicationStatusHistoryListAPIView.as_view(),
        name="application-status-history",
    ),
    path(
        "",
        ApplicationListCreateAPIView.as_view(),
        name="application-list-create",
    ),
]