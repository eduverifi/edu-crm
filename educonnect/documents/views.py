import os

from django.http import FileResponse, JsonResponse
from django.middleware.csrf import get_token
from django.shortcuts import get_object_or_404
from django.utils import timezone
from django.views.decorators.csrf import ensure_csrf_cookie
from rest_framework import generics, status
from rest_framework.parsers import FormParser, MultiPartParser
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from educonnect.universities.models import University

from .models import Document
from .permissions import IsAgent, IsAgentOrReadOnlyAuthorized
from .serializers import (
    DocumentAttachSerializer,
    DocumentSerializer,
    DocumentUploadWithDetailsSerializer,
    DocumentVerificationSerializer,
)


def get_documents_for_user(user):
    """
    Return documents according to the logged-in user's role:
    - AGENT / ADMIN / superuser: all documents
    - STUDENT: only documents belonging to their Student profile
    - UNIVERSITY: only documents attached to applications for their active University
    """
    queryset = Document.objects.select_related("student", "application", "verified_by")

    if user.is_superuser or user.role in {"AGENT", "ADMIN"}:
        return queryset.all()

    if user.role == "STUDENT":
        return queryset.filter(student__user=user)

    if user.role == "UNIVERSITY":
        return queryset.filter(
            application__university__user=user,
            application__university__status=University.Status.ACTIVE,
        )

    return queryset.none()


class DocumentListCreateAPIView(generics.ListCreateAPIView):
    """List authorized documents (with optional student/application filters) or upload a new document."""

    serializer_class = DocumentSerializer
    permission_classes = [IsAuthenticated, IsAgentOrReadOnlyAuthorized]

    def get_queryset(self):
        queryset = get_documents_for_user(self.request.user)
        student_id = self.request.query_params.get("student")
        application_id = self.request.query_params.get("application")
        if student_id:
            queryset = queryset.filter(student_id=student_id)
        if application_id:
            queryset = queryset.filter(application_id=application_id)
        return queryset

class DocumentUploadWithDetailsAPIView(generics.CreateAPIView):
    """
    Upload a document together with its student-related details.
    Only Agents, Admins and Superusers can use this endpoint.
    """

    serializer_class = DocumentUploadWithDetailsSerializer
    permission_classes = [IsAuthenticated, IsAgent]
    parser_classes = [MultiPartParser, FormParser]

    def create(self, request, *args, **kwargs):
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        document = serializer.save()

        response_serializer = DocumentSerializer(
            document,
            context=self.get_serializer_context(),
        )

        return Response(
            response_serializer.data,
            status=status.HTTP_201_CREATED,
        )


class DocumentDetailAPIView(generics.RetrieveUpdateDestroyAPIView):
    """Retrieve, replace/update, or delete a document."""

    serializer_class = DocumentSerializer
    permission_classes = [IsAuthenticated, IsAgentOrReadOnlyAuthorized]

    def get_queryset(self):
        return get_documents_for_user(self.request.user)

    def perform_destroy(self, instance):
        stored_file = instance.document_file
        super().perform_destroy(instance)
        if stored_file and stored_file.name:
            stored_file.storage.delete(stored_file.name)


class DocumentDownloadAPIView(APIView):
    """Stream a protected document file only to authorized users."""

    permission_classes = [IsAuthenticated, IsAgentOrReadOnlyAuthorized]

    def get(self, request, pk):
        document = get_object_or_404(get_documents_for_user(request.user), pk=pk)
        if not document.document_file or not document.document_file.storage.exists(document.document_file.name):
            return Response(
                {"detail": "Stored document file was not found."},
                status=status.HTTP_404_NOT_FOUND,
            )

        filename = document.original_filename or os.path.basename(document.document_file.name)
        return FileResponse(
            document.document_file.open("rb"),
            as_attachment=True,
            filename=filename,
        )


class DocumentAttachAPIView(APIView):
    """Attach or detach a document to/from an application."""

    permission_classes = [IsAuthenticated, IsAgent]

    def post(self, request, pk):
        document = get_object_or_404(Document, pk=pk)
        serializer = DocumentAttachSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        application = serializer.validated_data.get("application")
        if application and document.student_id and application.student_id != document.student_id:
            return Response(
                {"detail": "Cannot attach a document to another student's application."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        if application and not document.student_id:
            document.student = application.student
        document.application = application
        document.save(update_fields=["student", "application", "updated_at"])

        return Response(DocumentSerializer(document).data, status=status.HTTP_200_OK)


class DocumentVerificationAPIView(APIView):
    """Allow agents/admins to verify or reject a document."""

    permission_classes = [IsAuthenticated, IsAgent]

    def patch(self, request, pk):
        document = get_object_or_404(Document, pk=pk)

        serializer = DocumentVerificationSerializer(
            document,
            data=request.data,
            partial=True,
        )
        serializer.is_valid(raise_exception=True)

        new_status = serializer.validated_data.get(
            "verification_status",
            document.verification_status,
        )

        if new_status == Document.VerificationStatus.PENDING:
            verified_by = None
            verification_date = None
        else:
            verified_by = request.user
            verification_date = timezone.now()

        document = serializer.save(
            verified_by=verified_by,
            verification_date=verification_date,
        )

        return Response(DocumentSerializer(document).data, status=status.HTTP_200_OK)


@ensure_csrf_cookie
def csrf_token_view(request):
    return JsonResponse({"csrfToken": get_token(request)})
