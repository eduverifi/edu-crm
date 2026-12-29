import mimetypes
from pathlib import Path

from django.db.models import Q
from django.http import FileResponse
from django.shortcuts import get_object_or_404
from django.utils import timezone
from django.utils.decorators import method_decorator
from django.views.decorators.clickjacking import xframe_options_sameorigin
from rest_framework import generics
from rest_framework import status
from rest_framework.exceptions import ValidationError
from rest_framework.parsers import FormParser
from rest_framework.parsers import MultiPartParser
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from educonnect.agencies.models import get_user_agency
from educonnect.applications.models import ApplicationDocument
from educonnect.students.models import StudentAgencyLink
from educonnect.students.permissions import IsStudent
from educonnect.universities.models import University

from .models import Document
from .permissions import IsAgencyVerifier
from .permissions import IsDocumentAuthorized
from .permissions import IsStudentOrApprovedAgency
from .serializers import EDITABLE_APPLICATION_STATUSES
from .serializers import DocumentAttachSerializer
from .serializers import DocumentSerializer
from .serializers import DocumentUploadWithDetailsSerializer
from .serializers import DocumentVerificationSerializer


def get_documents_for_user(user):
    """
    Return documents according to the logged-in user's role:
    - STUDENT: only documents belonging to their Student profile
    - AGENT: only documents belonging to APPROVED linked students
    - UNIVERSITY: only documents attached to visible applications for their university
    - ADMIN / others: none
    """
    queryset = Document.objects.select_related(
        "student",
        "application",
        "identity_record",
        "education_record",
        "verified_by",
        "verified_by_agency",
    ).prefetch_related("application_attachments")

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
            "waitlisted",
            "accepted",
            "rejected",
        ]
        return queryset.filter(
            Q(
                application__university__user=user,
                application__university__status=University.Status.ACTIVE,
                application__application_status__in=visible_statuses,
            )
            | Q(
                application_attachments__application__university__user=user,
                application_attachments__application__university__status=University.Status.ACTIVE,
                application_attachments__application__application_status__in=visible_statuses,
            ),
        ).distinct()

    return queryset.none()


class DocumentListCreateAPIView(generics.ListCreateAPIView):
    """List authorized documents or upload a new document."""

    serializer_class = DocumentSerializer
    permission_classes = [IsAuthenticated, IsDocumentAuthorized]

    def get_queryset(self):
        queryset = get_documents_for_user(self.request.user)
        student_id = self.request.query_params.get("student")
        application_id = self.request.query_params.get("application")
        if student_id:
            queryset = queryset.filter(student_id=student_id)
        if application_id:
            queryset = queryset.filter(
                Q(application_id=application_id)
                | Q(application_attachments__application_id=application_id),
            ).distinct()
        return queryset


class DocumentUploadWithDetailsAPIView(generics.CreateAPIView):
    """
    Upload a document together with its student-related details.
    Allowed only for STUDENT (student owns uploaded document files).
    """

    serializer_class = DocumentUploadWithDetailsSerializer
    permission_classes = [IsAuthenticated, IsStudent]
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

    def _has_locked_application(self, instance):
        if (
            instance.application_id is not None
            and instance.application.application_status
            not in EDITABLE_APPLICATION_STATUSES
        ):
            return True
        return instance.application_attachments.exclude(
            application__application_status__in=EDITABLE_APPLICATION_STATUSES,
        ).exists()

    def perform_update(self, serializer):
        instance = serializer.instance
        if self._has_locked_application(instance):
            raise ValidationError(
                {
                    "detail": (
                        "Documents attached to a submitted, under_review, accepted, "
                        "or rejected application cannot be modified or replaced."
                    ),
                },
            )
        serializer.save()

    def perform_destroy(self, instance):
        if self._has_locked_application(instance):
            raise ValidationError(
                {
                    "detail": (
                        "Documents attached to a submitted, under_review, accepted, "
                        "or rejected application cannot be deleted."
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
        if not document.document_file or not document.document_file.storage.exists(
            document.document_file.name,
        ):
            return Response(
                {"detail": "Stored document file was not found."},
                status=status.HTTP_404_NOT_FOUND,
            )

        filename = (
            document.original_filename
            or Path(
                document.document_file.name,
            ).name
        )
        inline = str(request.query_params.get("inline", "")).lower() in (
            "1",
            "true",
            "yes",
        )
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

    def _detach_document(self, document, detach_application):
        target_detach = detach_application or document.application
        if (
            target_detach is not None
            and target_detach.application_status not in EDITABLE_APPLICATION_STATUSES
        ):
            return Response(
                {
                    "detail": (
                        "Cannot detach or move a document from a submitted, "
                        "under_review, accepted, or rejected application."
                    ),
                },
                status=status.HTTP_400_BAD_REQUEST,
            )
        if target_detach is not None:
            ApplicationDocument.objects.filter(
                application=target_detach,
                document=document,
            ).delete()
            if document.application_id == target_detach.id:
                next_link = document.application_attachments.select_related(
                    "application",
                ).first()
                document.application = next_link.application if next_link else None
                document.save(update_fields=["application", "updated_at"])
        else:
            ApplicationDocument.objects.filter(document=document).delete()
            document.application = None
            document.save(update_fields=["application", "updated_at"])
        return Response(DocumentSerializer(document).data, status=status.HTTP_200_OK)

    def _validate_attach_target(self, request, document, application, education_record):
        error_detail = None
        if (
            request.user.role == "STUDENT"
            and application.student.user_id != request.user.id
        ):
            error_detail = "You can only attach documents to your own application."
        elif request.user.role == "AGENT":
            agency = get_user_agency(request.user)
            if (
                not agency
                or not application.student.agency_links.filter(
                    agency=agency,
                    status=StudentAgencyLink.Status.APPROVED,
                ).exists()
            ):
                error_detail = (
                    "You can only attach documents to approved linked students' "
                    "applications."
                )

        if error_detail is None and (
            application.application_status not in EDITABLE_APPLICATION_STATUSES
        ):
            error_detail = (
                "Documents can only be attached to applications in "
                "draft, ready, or more_info status."
            )
        elif error_detail is None and (
            document.verification_status == Document.VerificationStatus.REJECTED
        ):
            error_detail = (
                "Rejected documents cannot be attached. "
                "Replace and verify the file first."
            )
        elif error_detail is None and (
            document.student_id and application.student_id != document.student_id
        ):
            error_detail = "Cannot attach a document to another student's application."
        elif error_detail is None and (
            education_record and education_record.student_id != application.student_id
        ):
            error_detail = "Education record does not belong to this student."

        if error_detail:
            return Response(
                {"detail": error_detail},
                status=status.HTTP_400_BAD_REQUEST,
            )
        return None

    def post(self, request, pk):
        document = get_object_or_404(
            get_documents_for_user(request.user).select_related(
                "application",
                "education_record",
            ),
            pk=pk,
        )

        serializer = DocumentAttachSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        application = serializer.validated_data.get("application")
        detach_application = serializer.validated_data.get("detach_application")
        requirement_key = serializer.validated_data.get("requirement_key", "")
        education_record = (
            serializer.validated_data.get("education_record")
            or document.education_record
        )

        if application is None:
            return self._detach_document(document, detach_application)

        error_response = self._validate_attach_target(
            request,
            document,
            application,
            education_record,
        )
        if error_response is not None:
            return error_response

        if not document.student_id:
            document.student = application.student
            document.save(update_fields=["student", "updated_at"])

        attachment, created = ApplicationDocument.objects.get_or_create(
            application=application,
            document=document,
            defaults={
                "education_record": education_record,
                "category": document.document_category or "",
                "requirement_key": requirement_key,
                "verification_status": document.verification_status,
                "verified_by": document.verified_by,
                "verified_by_agency": document.verified_by_agency,
                "verified_at": document.verification_date,
                "review_comments": document.review_comments or "",
            },
        )
        if not created and (requirement_key or education_record):
            attachment.education_record = education_record
            if requirement_key:
                attachment.requirement_key = requirement_key
            attachment.save(
                update_fields=["education_record", "requirement_key", "updated_at"],
            )

        if document.application_id is None:
            document.application = application
            document.save(update_fields=["application", "updated_at"])

        return Response(DocumentSerializer(document).data, status=status.HTTP_200_OK)


class DocumentVerificationAPIView(APIView):
    """Allow linked agencies to verify or reject a student's document."""

    permission_classes = [IsAuthenticated, IsAgencyVerifier]

    def patch(self, request, pk):
        document = get_object_or_404(
            get_documents_for_user(request.user).select_related("application"),
            pk=pk,
        )
        has_locked_attachment = (
            document.application_id is not None
            and document.application.application_status
            not in EDITABLE_APPLICATION_STATUSES
        ) or document.application_attachments.exclude(
            application__application_status__in=EDITABLE_APPLICATION_STATUSES,
        ).exists()
        if has_locked_attachment:
            return Response(
                {
                    "detail": (
                        "Cannot change verification status while the document is "
                        "attached to a submitted, under_review, accepted, or "
                        "rejected application."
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

        now = timezone.now()
        agency = get_user_agency(request.user)
        document = serializer.save(
            verified_by=request.user,
            verified_by_agency=agency,
            verification_date=now,
        )
        ApplicationDocument.objects.filter(
            document=document,
            application__application_status__in=EDITABLE_APPLICATION_STATUSES,
        ).update(
            verification_status=document.verification_status,
            verified_by=request.user,
            verified_by_agency=agency,
            verified_at=now,
            review_comments=document.review_comments or "",
        )

        return Response(DocumentSerializer(document).data, status=status.HTTP_200_OK)
