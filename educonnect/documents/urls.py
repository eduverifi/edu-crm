from django.urls import path

from .views import (
    DocumentAttachAPIView,
    DocumentDetailAPIView,
    DocumentDownloadAPIView,
    DocumentListCreateAPIView,
    DocumentVerificationAPIView,
    csrf_token_view,
)

app_name = "documents"

urlpatterns = [
    path("csrf/", csrf_token_view, name="csrf-token"),
    path("", DocumentListCreateAPIView.as_view(), name="document-list-create"),
    path("<int:pk>/", DocumentDetailAPIView.as_view(), name="document-detail"),
    path("<int:pk>/download/", DocumentDownloadAPIView.as_view(), name="document-download"),
    path("<int:pk>/attach/", DocumentAttachAPIView.as_view(), name="document-attach"),
    path(
        "<int:pk>/verification/",
        DocumentVerificationAPIView.as_view(),
        name="document-verification",
    ),
]
