from django.contrib import admin

from .models import EducationRecord
from .models import EnglishTest
from .models import Student
from .models import StudentIdentity
from .models import WorkExperience


@admin.register(Student)
class StudentAdmin(admin.ModelAdmin):
    list_display = (
        "id",
        "first_name",
        "last_name",
        "email_address",
        "mobile_number",
        "applicant_type",
        "created_at",
    )
    search_fields = (
        "first_name",
        "last_name",
        "email_address",
        "mobile_number",
    )
    list_filter = ("applicant_type", "gender", "created_at")
    readonly_fields = ("created_at", "updated_at")


@admin.register(StudentIdentity)
class StudentIdentityAdmin(admin.ModelAdmin):
    list_display = (
        "student",
        "document_type",
        "document_number",
        "verification_status",
        "is_primary_identity_document",
    )
    search_fields = ("document_number", "student__first_name")
    list_filter = ("verification_status", "document_type")


@admin.register(EnglishTest)
class EnglishTestAdmin(admin.ModelAdmin):
    list_display = (
        "student",
        "english_test_type",
        "test_date",
        "overall_score",
    )
    search_fields = ("student__first_name", "english_test_type")


@admin.register(EducationRecord)
class EducationRecordAdmin(admin.ModelAdmin):
    list_display = (
        "student",
        "education_level",
        "qualification_name",
        "institution_name",
        "completion_date",
    )
    list_filter = ("education_level",)
    search_fields = (
        "student__first_name",
        "qualification_name",
        "institution_name",
        "school_name",
    )


@admin.register(WorkExperience)
class WorkExperienceAdmin(admin.ModelAdmin):
    list_display = (
        "student",
        "employer_company_name",
        "job_title",
        "employment_type",
        "currently_employed",
    )
    search_fields = (
        "student__first_name",
        "employer_company_name",
        "job_title",
    )
