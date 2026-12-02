
from django.contrib import admin

from .models import University


@admin.register(University)
class UniversityAdmin(admin.ModelAdmin):

    list_display = (
        "id",
        "name",
        "user",
        "official_email",
        "country",
        "city",
        "status",
        "created_at",
    )

    list_filter = (
        "status",
        "country",
    )

    search_fields = (
        "name",
        "official_email",
        "registration_number",
        "user__email",
    )

    readonly_fields = (
        "created_at",
        "updated_at",
    )

    ordering = ("-created_at",)
