from django.shortcuts import render

from educonnect.departments.models import Department
from educonnect.universities.decorators import university_required

from .models import Course


@university_required
def course_list_page_view(request):

    courses = (
        Course.objects.filter(
            department__university=request.university,
        )
        .select_related(
            "department",
        )
        .order_by("course_name")
    )

    departments = Department.objects.filter(
        university=request.university,
        status=Department.Status.ACTIVE,
    ).order_by("name")

    return render(
        request,
        "courses/course_list.html",
        {
            "courses": courses,
            "departments": departments,
            "university": request.university,
        },
    )
