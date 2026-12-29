from django.shortcuts import get_object_or_404
from rest_framework import generics
from rest_framework import status
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from educonnect.universities.models import University

from .models import Course
from .permissions import IsActiveUniversityUser
from .serializers import CourseSerializer


class CourseListCreateAPIView(generics.ListCreateAPIView):
    """
    List courses and create new courses for the logged-in university.
    """

    serializer_class = CourseSerializer

    permission_classes = [
        IsAuthenticated,
        IsActiveUniversityUser,
    ]

    def get_queryset(self):
        return (
            Course.objects.filter(
                department__university__user=self.request.user,
                department__university__status=University.Status.ACTIVE,
            )
            .select_related("department")
            .order_by("course_name")
        )


class CourseDetailAPIView(generics.RetrieveUpdateAPIView):
    """
    Retrieve and update a course belonging to the logged-in university.
    """

    serializer_class = CourseSerializer

    permission_classes = [
        IsAuthenticated,
        IsActiveUniversityUser,
    ]

    lookup_field = "course_id"
    lookup_url_kwarg = "course_id"

    def get_queryset(self):
        return Course.objects.filter(
            department__university__user=self.request.user,
            department__university__status=University.Status.ACTIVE,
        ).select_related("department")


class CourseToggleStatusAPIView(APIView):
    """
    Activate or deactivate a course.
    """

    permission_classes = [
        IsAuthenticated,
        IsActiveUniversityUser,
    ]

    def patch(self, request, course_id):

        course = get_object_or_404(
            Course.objects.filter(
                department__university__user=request.user,
                department__university__status=University.Status.ACTIVE,
            ),
            course_id=course_id,
        )

        if course.status == Course.Status.ACTIVE:
            course.status = Course.Status.INACTIVE
        else:
            course.status = Course.Status.ACTIVE

        course.save(update_fields=["status"])

        serializer = CourseSerializer(
            course,
            context={"request": request},
        )

        return Response(
            serializer.data,
            status=status.HTTP_200_OK,
        )
