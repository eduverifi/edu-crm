from django.urls import path

from .views import (
    DocumentAttachAPIView,
    DocumentDetailAPIView,
    DocumentDownloadAPIView,
    DocumentListCreateAPIView,
    DocumentUploadWithDetailsAPIView,
    DocumentVerificationAPIView,
    csrf_token_view,
)

app_name = "documents"

urlpatterns = [
    path("csrf/", csrf_token_view, name="csrf-token"),
    path("", DocumentListCreateAPIView.as_view(), name="document-list-create"),
    path(
    "upload-with-details/",
    DocumentUploadWithDetailsAPIView.as_view(),
    name="document-upload-with-details",
    ),
    path("<int:pk>/", DocumentDetailAPIView.as_view(), name="document-detail"),
    path("<int:pk>/download/", DocumentDownloadAPIView.as_view(), name="document-download"),
    path("<int:pk>/attach/", DocumentAttachAPIView.as_view(), name="document-attach"),
    path(
        "<int:pk>/verification/",
        DocumentVerificationAPIView.as_view(),
        name="document-verification",
    ),
]
