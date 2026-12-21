from django.contrib import admin

from .models import (
    Application,
    ApplicationDocument,
    ApplicationEducationRecord,
    ApplicationStatusHistory,
)


class ApplicationStatusHistoryInline(admin.TabularInline):
    model = ApplicationStatusHistory
    extra = 0
    can_delete = False
    readonly_fields = (
        "previous_status",
        "new_status",
        "changed_by",
        "remarks",
        "changed_at",
    )


@admin.register(Application)
class ApplicationAdmin(admin.ModelAdmin):
    list_display = (
        "application_number",
        "student",
        "university",
        "course",
        "application_status",
        "intake",
        "created_at",
    )
    list_select_related = ("student", "university", "course")
    list_filter = ("application_status", "intake")
    readonly_fields = ("application_number", "created_at", "updated_at")
    search_fields = (
        "application_number",
        "external_reference",
        "student__first_name",
        "student__last_name",
        "university__name",
        "course__course_name",
    )
    inlines = [ApplicationStatusHistoryInline]


@admin.register(ApplicationStatusHistory)
class ApplicationStatusHistoryAdmin(admin.ModelAdmin):
    list_display = (
        "application",
        "previous_status",
        "new_status",
        "changed_by",
        "changed_at",
    )
    list_select_related = ("application", "changed_by")
    list_filter = ("new_status",)
    readonly_fields = (
        "application",
        "previous_status",
        "new_status",
        "changed_by",
        "remarks",
        "changed_at",
    )

    def has_add_permission(self, request):
        return False

    def has_delete_permission(self, request, obj=None):
        return False