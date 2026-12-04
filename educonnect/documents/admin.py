from django.contrib import admin

from .models import Document


@admin.register(Document)
class DocumentAdmin(admin.ModelAdmin):
    list_display = (
        "id",
        "document_name",
        "document_category",
        "student",
        "application",
        "file_size",
        "expiry_date",
        "verification_status",
        "verified_by",
        "uploaded_at",
    )
    list_filter = (
        "document_category",
        "verification_status",
        "uploaded_at",
        "expiry_date",
    )
    search_fields = (
        "document_name",
        "original_filename",
        "student__first_name",
        "student__last_name",
        "application__application_number",
    )
    readonly_fields = (
        "uploaded_at",
        "created_at",
        "updated_at",
        "file_size",
        "original_filename",
    )
    ordering = ("-uploaded_at",)
