
from django.http import JsonResponse
from django.middleware.csrf import get_token
from django.views.decorators.csrf import ensure_csrf_cookie

from django.shortcuts import get_object_or_404
from django.utils import timezone

from rest_framework import generics, status
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from educonnect.students.models import Student

from .models import Document
from .permissions import IsAgent, IsAgentOrReadOnlyStudent
from .serializers import (
    DocumentSerializer,
    DocumentVerificationSerializer,
)


def get_documents_for_user(user):
    """
    Return documents according to the logged-in user's role.

    Agents can access all documents.
    Students can access only their own documents.
    Other roles cannot access documents.
    """

    queryset = Document.objects.select_related("verified_by")

    if user.role == "AGENT":
        return queryset.all()

    if user.role == "STUDENT":
        student_ids = Student.objects.filter(
            user=user
        ).values_list("id", flat=True)

        return queryset.filter(student__in=student_ids)

    return queryset.none()


class DocumentListCreateAPIView(generics.ListCreateAPIView):
    """
    List documents or upload a new document.
    """

    serializer_class = DocumentSerializer
    permission_classes = [
        IsAuthenticated,
        IsAgentOrReadOnlyStudent,
    ]

    def get_queryset(self):
        return get_documents_for_user(self.request.user)


class DocumentDetailAPIView(generics.RetrieveAPIView):
    """
    Retrieve a particular document.
    """

    serializer_class = DocumentSerializer
    permission_classes = [
        IsAuthenticated,
        IsAgentOrReadOnlyStudent,
    ]

    def get_queryset(self):
        return get_documents_for_user(self.request.user)


class DocumentVerificationAPIView(APIView):
    """
    Allow agents to verify or reject a document.
    """

    permission_classes = [
        IsAuthenticated,
        IsAgent,
    ]

    def patch(self, request, pk):

        document = get_object_or_404(
            Document,
            pk=pk,
        )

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

        response_serializer = DocumentSerializer(document)

        return Response(
            response_serializer.data,
            status=status.HTTP_200_OK,
        )
@ensure_csrf_cookie
def csrf_token_view(request):
    """
    Return a CSRF token for frontend requests.
    Also ensures that the CSRF cookie is set.
    """
    return JsonResponse({
        "csrfToken": get_token(request)
    })