
from django.urls import path

from .views import (
    DocumentListCreateAPIView,
    DocumentDetailAPIView,
    DocumentVerificationAPIView,
    csrf_token_view,
)

app_name = "documents"

urlpatterns = [

    path(
        "csrf/",
        csrf_token_view,
        name="csrf-token",
    ),

    path(
        "",
        DocumentListCreateAPIView.as_view(),
        name="document-list-create",
    ),
    path(
        "<int:pk>/",
        DocumentDetailAPIView.as_view(),
        name="document-detail",
    ),
    path(
        "<int:pk>/verification/",
        DocumentVerificationAPIView.as_view(),
        name="document-verification",
    ),
]