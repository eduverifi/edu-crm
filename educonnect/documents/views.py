import mimetypes
import os

from django.http import FileResponse
from django.shortcuts import get_object_or_404
from django.utils import timezone
from django.utils.decorators import method_decorator
from django.views.decorators.clickjacking import xframe_options_sameorigin
from rest_framework import generics, status
from rest_framework.exceptions import ValidationError
from rest_framework.parsers import FormParser, MultiPartParser
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from educonnect.agencies.models import get_user_agency
from educonnect.students.models import StudentAgencyLink
from educonnect.universities.models import University

from .models import Document
from .permissions import (
    IsAgencyVerifier,
    IsDocumentAuthorized,
    IsStudentOrApprovedAgency,
)
from .serializers import (
    EDITABLE_APPLICATION_STATUSES,
    DocumentAttachSerializer,
    DocumentSerializer,
    DocumentUploadWithDetailsSerializer,
    DocumentVerificationSerializer,
)


def get_documents_for_user(user):
    """
    Return documents according to the logged-in user's role:
    - STUDENT: only documents belonging to their Student profile
    - AGENT: only documents belonging to APPROVED linked students
    - UNIVERSITY: only documents attached to visible applications for their active university
    - ADMIN / others: none
    """
    queryset = Document.objects.select_related(
        "student",
        "application",
        "verified_by",
        "verified_by_agency",
    )

    if user.role == "STUDENT":
        return queryset.filter(student__user=user)

    if user.role == "AGENT":
        agency = get_user_agency(user)
        if not agency:
            return queryset.none()
        return queryset.filter(
            student__agency_links__agency=agency,
            student__agency_links__status=StudentAgencyLink.Status.APPROVED,
        ).distinct()

    if user.role == "UNIVERSITY":
        visible_statuses = [
            "submitted",
            "under_review",
            "more_info",
            "accepted",
            "rejected",
        ]
        return queryset.filter(
            application__university__user=user,
            application__university__status=University.Status.ACTIVE,
            application__application_status__in=visible_statuses,
        ).distinct()

    return queryset.none()


class DocumentListCreateAPIView(generics.ListCreateAPIView):
    """List authorized documents (with optional student/application filters) or upload a new document."""

    serializer_class = DocumentSerializer
    permission_classes = [IsAuthenticated, IsDocumentAuthorized]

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
    Allowed for Students and APPROVED linked Agencies.
    """

    serializer_class = DocumentUploadWithDetailsSerializer
    permission_classes = [IsAuthenticated, IsStudentOrApprovedAgency]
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
    permission_classes = [IsAuthenticated, IsDocumentAuthorized]

    def get_queryset(self):
        return get_documents_for_user(self.request.user)

    def perform_update(self, serializer):
        instance = serializer.instance
        if (
            instance.application_id is not None
            and instance.application.application_status not in EDITABLE_APPLICATION_STATUSES
        ):
            raise ValidationError(
                {
                    "detail": (
                        "Documents attached to a submitted, under_review, accepted, or rejected "
                        "application cannot be modified or replaced."
                    ),
                },
            )
        serializer.save()

    def perform_destroy(self, instance):
        if (
            instance.application_id is not None
            and instance.application.application_status not in EDITABLE_APPLICATION_STATUSES
        ):
            raise ValidationError(
                {
                    "detail": (
                        "Documents attached to a submitted, under_review, accepted, or rejected "
                        "application cannot be deleted."
                    ),
                },
            )
        stored_file = instance.document_file
        super().perform_destroy(instance)
        if stored_file and stored_file.name:
            stored_file.storage.delete(stored_file.name)


@method_decorator(xframe_options_sameorigin, name="dispatch")
class DocumentDownloadAPIView(APIView):
    """Stream or inline-preview a protected document file only to authorized users."""

    permission_classes = [IsAuthenticated, IsDocumentAuthorized]

    def get(self, request, pk):
        document = get_object_or_404(get_documents_for_user(request.user), pk=pk)
        if not document.document_file or not document.document_file.storage.exists(document.document_file.name):
            return Response(
                {"detail": "Stored document file was not found."},
                status=status.HTTP_404_NOT_FOUND,
            )

        filename = document.original_filename or os.path.basename(document.document_file.name)
        inline = str(request.query_params.get("inline", "")).lower() in ("1", "true", "yes")
        guessed_type, _ = mimetypes.guess_type(filename)
        return FileResponse(
            document.document_file.open("rb"),
            as_attachment=not inline,
            filename=filename,
            content_type=guessed_type or "application/octet-stream",
        )


class DocumentAttachAPIView(APIView):
    """Attach or detach a non-rejected document to/from an editable application."""

    permission_classes = [IsAuthenticated, IsStudentOrApprovedAgency]

    def post(self, request, pk):
        document = get_object_or_404(
            get_documents_for_user(request.user).select_related("application"),
            pk=pk,
        )
        if (
            document.application_id is not None
            and document.application.application_status not in EDITABLE_APPLICATION_STATUSES
        ):
            return Response(
                {
                    "detail": (
                        "Cannot detach or move a document from a submitted, under_review, "
                        "accepted, or rejected application."
                    ),
                },
                status=status.HTTP_400_BAD_REQUEST,
            )

        serializer = DocumentAttachSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        application = serializer.validated_data.get("application")
        if application is not None:
            if request.user.role == "STUDENT" and application.student.user_id != request.user.id:
                return Response(
                    {"detail": "You can only attach documents to your own application."},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            if request.user.role == "AGENT":
                agency = get_user_agency(request.user)
                if not agency or not application.student.agency_links.filter(
                    agency=agency,
                    status=StudentAgencyLink.Status.APPROVED,
                ).exists():
                    return Response(
                        {"detail": "You can only attach documents to approved linked students' applications."},
                        status=status.HTTP_400_BAD_REQUEST,
                    )
            if application.application_status not in EDITABLE_APPLICATION_STATUSES:
                return Response(
                    {
                        "detail": (
                            "Documents can only be attached to applications in "
                            "draft, ready, or more_info status."
                        ),
                    },
                    status=status.HTTP_400_BAD_REQUEST,
                )
            if document.verification_status == Document.VerificationStatus.REJECTED:
                return Response(
                    {"detail": "Rejected documents cannot be attached. Replace and verify the file first."},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            if document.student_id and application.student_id != document.student_id:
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
    """Allow linked agencies to verify or reject a student's document."""

    permission_classes = [IsAuthenticated, IsAgencyVerifier]

    def patch(self, request, pk):
        document = get_object_or_404(
            get_documents_for_user(request.user).select_related("application"),
            pk=pk,
        )
        if (
            document.application_id is not None
            and document.application.application_status not in EDITABLE_APPLICATION_STATUSES
        ):
            return Response(
                {
                    "detail": (
                        "Cannot change verification status while the document is attached to a "
                        "submitted, under_review, accepted, or rejected application."
                    ),
                },
                status=status.HTTP_400_BAD_REQUEST,
            )

        serializer = DocumentVerificationSerializer(
            document,
            data=request.data,
            partial=True,
        )
        serializer.is_valid(raise_exception=True)

        document = serializer.save(
            verified_by=request.user,
            verified_by_agency=get_user_agency(request.user),
            verification_date=timezone.now(),
        )

        return Response(DocumentSerializer(document).data, status=status.HTTP_200_OK)