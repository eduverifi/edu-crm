
from django.contrib import admin

from .models import University
from .models import UniversityCampusImage


class UniversityCampusImageInline(admin.TabularInline):
    model = UniversityCampusImage
    extra = 0
    readonly_fields = ("uploaded_at",)


@admin.register(University)
class UniversityAdmin(admin.ModelAdmin):

    list_display = (
        "id",
        "name",
        "institution_type",
        "user",
        "official_email",
        "country",
        "city",
        "status",
        "created_at",
    )

    list_filter = (
        "status",
        "institution_type",
        "country",
    )

    search_fields = (
        "name",
        "official_email",
        "admissions_email",
        "registration_number",
        "accreditation_reference_number",
        "user__email",
    )

    readonly_fields = (
        "created_at",
        "updated_at",
    )

    inlines = (UniversityCampusImageInline,)

    ordering = ("-created_at",)
