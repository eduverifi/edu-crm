from django.urls import path

from .views import (
    ApplicationConfirmSubmitAPIView,
    ApplicationDetailUpdateAPIView,
    ApplicationListCreateAPIView,
    ApplicationStatusHistoryListAPIView,
    ApplicationStatusUpdateAPIView,
    ApplicationStudentDossierAPIView,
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
        "<int:pk>/student-dossier/",
        ApplicationStudentDossierAPIView.as_view(),
        name="application-student-dossier",
    ),
    path(
        "<int:pk>/confirm-submit/",
        ApplicationConfirmSubmitAPIView.as_view(),
        name="application-confirm-submit",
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