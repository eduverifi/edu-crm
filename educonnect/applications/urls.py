from django.urls import path

from .views import (
    ApplicationDetailUpdateAPIView,
    ApplicationListCreateAPIView,
    ApplicationStatusHistoryListAPIView,
    ApplicationStatusUpdateAPIView,
    CatalogCourseListAPIView,
    CatalogUniversityListAPIView,
)

urlpatterns = [
    path(
        "catalog/universities/",
        CatalogUniversityListAPIView.as_view(),
        name="catalog-universities",
    ),
    path(
        "catalog/courses/",
        CatalogCourseListAPIView.as_view(),
        name="catalog-courses",
    ),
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
        "<int:pk>/",
        ApplicationDetailUpdateAPIView.as_view(),
        name="application-detail-update",
    ),
    path(
        "",
        ApplicationListCreateAPIView.as_view(),
        name="application-list-create",
    ),
]
