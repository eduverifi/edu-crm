from django.urls import path

from .views import ApplicationConfirmSubmitAPIView
from .views import ApplicationDetailUpdateAPIView
from .views import ApplicationFormOptionsAPIView
from .views import ApplicationImportFromApiAPIView
from .views import ApplicationListCreateAPIView
from .views import ApplicationStatusHistoryListAPIView
from .views import ApplicationStatusUpdateAPIView
from .views import ApplicationStudentDossierAPIView
from .views import CatalogCourseListAPIView
from .views import CatalogUniversityListAPIView

urlpatterns = [
    path(
        "form-options/",
        ApplicationFormOptionsAPIView.as_view(),
        name="application-form-options",
    ),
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
        "<int:pk>/import-from-api/",
        ApplicationImportFromApiAPIView.as_view(),
        name="application-import-from-api",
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
