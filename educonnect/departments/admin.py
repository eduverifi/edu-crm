
from django.contrib import admin

from .models import Department


@admin.register(Department)
class DepartmentAdmin(admin.ModelAdmin):

    list_display = (
        "id",
        "name",
        "code",
        "university",
        "status",
        "created_at",
    )

    list_filter = (
        "status",
        "university",
    )

    search_fields = (
        "name",
        "code",
        "university__name",
    )

    readonly_fields = (
        "created_at",
        "updated_at",
    )

    ordering = ("name",)
