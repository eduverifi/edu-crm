from django.contrib import admin

from .models import Course


@admin.register(Course)
class CourseAdmin(admin.ModelAdmin):
    list_display = (
        "course_id",
        "course_name",
        "course_code",
        "department",
        "qualification_level",
        "seat_available",
        "application_start_date",
        "application_end_date",
        "status",
    )
    list_filter = ("status", "qualification_level", "study_mode", "delivery_mode")
    search_fields = (
        "course_name",
        "course_code",
        "department__name",
        "department__university__name",
    )
    ordering = ("course_name",)
