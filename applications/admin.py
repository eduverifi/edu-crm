from django.contrib import admin
from .models import Application, ApplicationStatusHistory


class ApplicationStatusHistoryInline(admin.TabularInline):
    model = ApplicationStatusHistory
    extra = 0


@admin.register(Application)
class ApplicationAdmin(admin.ModelAdmin):
    list_display = (
        "application_number",
        "student_id",
        "university_id",
        "course_id",
        "application_status",
        "intake",
        "created_at",
    )

    list_filter = (
        "application_status",
        "intake",
    )

    search_fields = (
        "application_number",
        "external_reference",
    )

    inlines = [ApplicationStatusHistoryInline]


@admin.register(ApplicationStatusHistory)
class ApplicationStatusHistoryAdmin(admin.ModelAdmin):
    list_display = (
        "application",
        "previous_status",
        "new_status",
        "changed_at",
    )

    list_filter = ("new_status",)