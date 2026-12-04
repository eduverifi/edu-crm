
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
        "student",
        "application",
    )

    readonly_fields = (
        "uploaded_at",
        "created_at",
        "updated_at",
        "file_size",
    )

    ordering = ("-uploaded_at",)

    fieldsets = (
        ("Student and Application", {
            "fields": ("student", "application"),
        }),
        ("Document Information", {
            "fields": (
                "document_category",
                "document_name",
                "document_file",
                "file_size",
                "expiry_date",
                "uploaded_at",
            ),
        }),
        ("Document Verification", {
            "fields": (
                "verification_status",
                "verified_by",
                "verification_date",
                "review_comments",
            ),
        }),
        ("System Information", {
            "fields": ("created_at", "updated_at"),
        }),
    )
