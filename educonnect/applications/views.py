from django.db import transaction
from django.shortcuts import get_object_or_404
from rest_framework import generics, status
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from educonnect.courses.models import Course
from educonnect.universities.models import University

from .models import Application, ApplicationStatusHistory
from .permissions import (
    IsAgentAdminOrUniversity,
    IsAgentOrAdmin,
    IsApplicationAccessAllowed,
)
from .serializers import (
    ApplicationSerializer,
    ApplicationStatusHistorySerializer,
    ApplicationStatusUpdateSerializer,
)

UNIVERSITY_REVIEW_STATUSES = {"under_review", "more_info", "accepted", "rejected"}


def _accessible_applications(user):
    queryset = Application.objects.select_related(
        "student",
        "university",
        "course",
        "course__department",
    )
    if user.is_superuser or user.role in {"AGENT", "ADMIN"}:
        return queryset.all()

    if user.role == "STUDENT":
        return queryset.filter(student__user=user)

    if user.role == "UNIVERSITY":
        return queryset.filter(
            university__user=user,
            university__status=University.Status.ACTIVE,
        )

    return queryset.none()


class ApplicationListCreateAPIView(generics.ListCreateAPIView):
    serializer_class = ApplicationSerializer

    def get_permissions(self):
        if self.request.method == "POST":
            return [IsAgentOrAdmin()]
        return [IsApplicationAccessAllowed()]

    def get_queryset(self):
        return _accessible_applications(self.request.user)


class ApplicationDetailUpdateAPIView(generics.RetrieveUpdateAPIView):
    serializer_class = ApplicationSerializer

    def get_permissions(self):
        if self.request.method in {"PUT", "PATCH"}:
            return [IsAgentOrAdmin()]
        return [IsApplicationAccessAllowed()]

    def get_queryset(self):
        return _accessible_applications(self.request.user)

    def perform_update(self, serializer):
        previous_status = serializer.instance.application_status
        with transaction.atomic():
            application = serializer.save()
            if application.application_status != previous_status:
                ApplicationStatusHistory.objects.create(
                    application=application,
                    previous_status=previous_status,
                    new_status=application.application_status,
                    changed_by=self.request.user,
                    remarks="Application updated.",
                )


class ApplicationStatusUpdateAPIView(APIView):
    permission_classes = [IsAgentAdminOrUniversity]

    def patch(self, request, pk):
        application = get_object_or_404(_accessible_applications(request.user), pk=pk)

        serializer = ApplicationStatusUpdateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        new_status = serializer.validated_data["new_status"]
        remarks = serializer.validated_data["remarks"]

        if request.user.role == "UNIVERSITY" and new_status not in UNIVERSITY_REVIEW_STATUSES:
            return Response(
                {
                    "detail": (
                        "Universities can only set review statuses: "
                        "under_review, more_info, accepted, or rejected."
                    ),
                },
                status=status.HTTP_403_FORBIDDEN,
            )

        previous_status = application.application_status
        if previous_status == new_status:
            return Response(
                {"detail": "Application already has this status."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        with transaction.atomic():
            ApplicationStatusHistory.objects.create(
                application=application,
                previous_status=previous_status,
                new_status=new_status,
                changed_by=request.user,
                remarks=remarks,
            )
            application.application_status = new_status
            application.save(update_fields=["application_status", "updated_at"])

        return Response(ApplicationSerializer(application).data, status=status.HTTP_200_OK)


class ApplicationStatusHistoryListAPIView(generics.ListAPIView):
    serializer_class = ApplicationStatusHistorySerializer
    permission_classes = [IsApplicationAccessAllowed]

    def get_queryset(self):
        application = get_object_or_404(
            _accessible_applications(self.request.user),
            pk=self.kwargs["pk"],
        )
        return ApplicationStatusHistory.objects.filter(
            application=application,
        ).select_related("changed_by").order_by("-changed_at")


class CatalogUniversityListAPIView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        universities = University.objects.filter(
            status=University.Status.ACTIVE,
        ).order_by("name")
        data = [
            {
                "id": uni.id,
                "name": uni.name,
                "country": uni.country,
                "city": uni.city,
            }
            for uni in universities
        ]
        return Response(data)


class CatalogCourseListAPIView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        courses = Course.objects.filter(
            status=Course.Status.ACTIVE,
            department__status="ACTIVE",
            department__university__status=University.Status.ACTIVE,
        ).select_related("department", "department__university").order_by("course_name")

        university_id = request.query_params.get("university")
        if university_id:
            courses = courses.filter(department__university_id=university_id)

        data = [
            {
                "course_id": course.course_id,
                "course_name": course.course_name,
                "department_id": course.department_id,
                "department_name": course.department.name,
                "university_id": course.department.university_id,
                "university_name": course.department.university.name,
                "seat_available": course.seat_available,
                "application_start_date": course.application_start_date,
                "application_end_date": course.application_end_date,
            }
            for course in courses
        ]
        return Response(data)
