from rest_framework import serializers

from educonnect.agencies.models import get_user_agency
from educonnect.courses.models import Course
from educonnect.departments.models import Department
from educonnect.documents.models import Document
from educonnect.students.models import EducationRecord
from educonnect.students.models import Student
from educonnect.students.models import StudentAgencyLink
from educonnect.universities.models import University

from .duplicates import find_cross_profile_duplicate
from .models import Application
from .models import ApplicationDocument
from .models import ApplicationEducationRecord
from .models import ApplicationStatusHistory
from .requirements import evaluate_application_document_requirements


class ApplicationStatusHistorySerializer(serializers.ModelSerializer):
    changed_by_name = serializers.SerializerMethodField()
    changed_by_role = serializers.CharField(
        source="changed_by.role",
        read_only=True,
        default="",
    )
    changed_by_agency_name = serializers.CharField(
        source="changed_by_agency.name",
        read_only=True,
        default="",
    )

    class Meta:
        model = ApplicationStatusHistory
        fields = [
            "id",
            "application",
            "previous_status",
            "new_status",
            "changed_by",
            "changed_by_name",
            "changed_by_role",
            "changed_by_agency",
            "changed_by_agency_name",
            "remarks",
            "changed_at",
        ]
        read_only_fields = fields

    def get_changed_by_name(self, obj):
        if not obj.changed_by:
            return "System"
        return obj.changed_by.name or obj.changed_by.email


class ApplicationStatusUpdateSerializer(serializers.Serializer):
    new_status = serializers.ChoiceField(
        choices=[choice for choice, _ in Application.STATUS_CHOICES],
    )
    remarks = serializers.CharField(required=False, allow_blank=True, default="")


class ApplicationSerializer(serializers.ModelSerializer):
    student = serializers.PrimaryKeyRelatedField(
        queryset=Student.objects.all(),
        required=False,
        allow_null=True,
    )
    student_name = serializers.SerializerMethodField()
    student_email = serializers.SerializerMethodField()
    university_name = serializers.CharField(
        source="university.name",
        read_only=True,
        default="",
    )
    course_name = serializers.CharField(
        source="course.course_name",
        read_only=True,
        default="",
    )
    course_qualification_level = serializers.CharField(
        source="course.qualification_level",
        read_only=True,
        default="",
    )
    department_name = serializers.CharField(
        source="course.department.name",
        read_only=True,
        default="",
    )
    created_by_name = serializers.SerializerMethodField()
    agency_name = serializers.CharField(
        source="agency.name",
        read_only=True,
        default="",
    )
    channel = serializers.SerializerMethodField()
    submit_requested_by_name = serializers.SerializerMethodField()
    submit_confirmed_by_name = serializers.SerializerMethodField()
    possible_duplicate = serializers.SerializerMethodField()
    duplicate_signals = serializers.SerializerMethodField()
    student_has_linked_agency = serializers.SerializerMethodField()
    document_requirements = serializers.SerializerMethodField()
    selected_education_ids = serializers.ListField(
        child=serializers.IntegerField(),
        required=False,
        write_only=True,
    )
    selected_education_records = serializers.SerializerMethodField()
    attachment_items = serializers.ListField(
        child=serializers.DictField(),
        required=False,
        write_only=True,
    )
    attachments = serializers.SerializerMethodField()

    class Meta:
        model = Application
        validators = []
        extra_kwargs = {
            "intake": {"required": False, "allow_blank": True},
        }
        fields = [
            "id",
            "student",
            "student_name",
            "student_email",
            "university",
            "university_name",
            "course",
            "course_name",
            "course_qualification_level",
            "department_name",
            "created_by",
            "created_by_name",
            "agency",
            "agency_name",
            "channel",
            "awaiting_student_confirmation",
            "submit_requested_by",
            "submit_requested_by_name",
            "submit_requested_at",
            "submit_confirmed_by",
            "submit_confirmed_by_name",
            "submit_confirmed_at",
            "possible_duplicate",
            "duplicate_signals",
            "student_has_linked_agency",
            "document_requirements",
            "selected_education_ids",
            "selected_education_records",
            "attachment_items",
            "attachments",
            "application_number",
            "intake",
            "application_status",
            "submission_method",
            "submission_date",
            "external_reference",
            "notes",
            "created_at",
            "updated_at",
        ]
        read_only_fields = [
            "id",
            "created_by",
            "created_by_name",
            "agency",
            "agency_name",
            "channel",
            "awaiting_student_confirmation",
            "submit_requested_by",
            "submit_requested_by_name",
            "submit_requested_at",
            "submit_confirmed_by",
            "submit_confirmed_by_name",
            "submit_confirmed_at",
            "possible_duplicate",
            "duplicate_signals",
            "student_has_linked_agency",
            "document_requirements",
            "selected_education_records",
            "attachments",
            "application_number",
            "submission_date",
            "created_at",
            "updated_at",
        ]

    def get_student_name(self, obj):
        if not obj.student:
            return ""
        full_name = f"{obj.student.first_name} {obj.student.last_name}".strip()
        return full_name or obj.student.email_address or f"Student #{obj.student.id}"

    def get_student_email(self, obj):
        if not obj.student:
            return ""
        return obj.student.email_address or (
            obj.student.user.email if obj.student.user_id else ""
        )

    def _display_user(self, user):
        if not user:
            return ""
        return user.name or user.email

    def get_created_by_name(self, obj):
        return self._display_user(obj.created_by)

    def get_submit_requested_by_name(self, obj):
        return self._display_user(obj.submit_requested_by)

    def get_submit_confirmed_by_name(self, obj):
        return self._display_user(obj.submit_confirmed_by)

    def get_channel(self, obj):
        if obj.agency:
            return f"Agency: {obj.agency.name}"
        return "Direct (Student)"

    def get_duplicate_signals(self, obj):
        signals_map = self.context.get("duplicate_signals_map") or {}
        return signals_map.get(obj.id, [])

    def get_possible_duplicate(self, obj):
        return bool(self.get_duplicate_signals(obj))

    def get_student_has_linked_agency(self, obj):
        if not obj.student:
            return False
        return obj.student.agency_links.filter(
            status=StudentAgencyLink.Status.APPROVED,
        ).exists()

    def get_document_requirements(self, obj):
        return evaluate_application_document_requirements(obj)

    def get_selected_education_records(self, obj):
        return list(
            obj.selected_educations.values_list("education_record_id", flat=True),
        )

    def get_attachments(self, obj):
        seen_doc_ids = set()
        results = []
        for att in obj.application_documents.select_related(
            "document",
            "document__education_record",
            "education_record",
        ).all():
            seen_doc_ids.add(att.document_id)
            doc = att.document
            edu_rec = att.education_record or doc.education_record
            results.append(
                {
                    "id": att.id,
                    "application": att.application_id,
                    "document": att.document_id,
                    "document_name": doc.document_name,
                    "original_filename": doc.original_filename,
                    "category": att.category or doc.document_category,
                    "requirement_key": att.requirement_key,
                    "education_record": edu_rec.id if edu_rec else None,
                    "education_level": edu_rec.education_level if edu_rec else "",
                    "verification_status": att.verification_status
                    or doc.verification_status,
                    "review_comments": att.review_comments or doc.review_comments,
                    "uploaded_at": doc.uploaded_at,
                },
            )
        for doc in obj.documents.select_related("education_record").all():
            if doc.id in seen_doc_ids:
                continue
            edu_rec = doc.education_record
            results.append(
                {
                    "id": None,
                    "application": obj.id,
                    "document": doc.id,
                    "document_name": doc.document_name,
                    "original_filename": doc.original_filename,
                    "category": doc.document_category,
                    "requirement_key": "",
                    "education_record": edu_rec.id if edu_rec else None,
                    "education_level": edu_rec.education_level if edu_rec else "",
                    "verification_status": doc.verification_status,
                    "review_comments": doc.review_comments,
                    "uploaded_at": doc.uploaded_at,
                },
            )
        return results

    def _resolve_actor_student(self, user, provided_student):
        if user.role == "STUDENT":
            own_student = Student.objects.filter(user=user).first()
            if not own_student:
                raise serializers.ValidationError(
                    {"student": "No student profile found for your account."},
                )
            if provided_student and provided_student.id != own_student.id:
                raise serializers.ValidationError(
                    {"student": "You can only create or manage your own applications."},
                )
            return own_student, None

        if user.role == "AGENT":
            agency = get_user_agency(user)
            if not agency:
                raise serializers.ValidationError(
                    {"detail": "No active agency membership found for your account."},
                )
            if not provided_student:
                raise serializers.ValidationError(
                    {"student": "This field is required."},
                )
            is_linked = StudentAgencyLink.objects.filter(
                student=provided_student,
                agency=agency,
                status=StudentAgencyLink.Status.APPROVED,
            ).exists()
            if not is_linked:
                raise serializers.ValidationError(
                    {"student": "You can only act for students linked to your agency."},
                )
            return provided_student, agency

        raise serializers.ValidationError(
            {"detail": "Your role cannot create or modify applications."},
        )

    def _resolve_actor_for_validate(self, attrs, user, *, is_create: bool):
        if not (user and user.is_authenticated):
            student = attrs.get("student") or (
                self.instance.student if self.instance else None
            )
            return student, None

        if is_create:
            student, actor_agency = self._resolve_actor_student(
                user,
                attrs.get("student"),
            )
            attrs["student"] = student
        else:
            if "student" in attrs and attrs["student"] != self.instance.student:
                raise serializers.ValidationError(
                    {
                        "student": (
                            "Cannot change the student of an existing application."
                        ),
                    },
                )
            student = self.instance.student
            actor_agency = get_user_agency(user) if user.role == "AGENT" else None

        if user.role == "STUDENT":
            attrs["submission_method"] = "PORTAL"
            attrs["external_reference"] = ""
        return student, actor_agency

    def _validate_university_course_intake(self, attrs, *, is_create: bool):
        university = attrs.get("university") or (
            self.instance.university if self.instance else None
        )
        course = attrs.get("course") or (
            self.instance.course if self.instance else None
        )
        if not university:
            raise serializers.ValidationError({"university": "University is required."})
        if not course:
            raise serializers.ValidationError({"course": "Course is required."})
        if course.department.university_id != university.id:
            raise serializers.ValidationError(
                {"course": "Selected course does not belong to the chosen university."},
            )

        raw_intake = (
            attrs.get("intake")
            if "intake" in attrs
            else (self.instance.intake if self.instance else "")
        )
        intake = (raw_intake or "").strip()
        course_explicit_intake = (course.intake or "").strip()

        if is_create or "course" in attrs:
            if course_explicit_intake:
                intake = course_explicit_intake
            elif not intake:
                intake = course.effective_intake

        if "intake" in attrs or is_create or "course" in attrs:
            if not intake:
                raise serializers.ValidationError({"intake": "Intake is required."})
            attrs["intake"] = intake

        if (is_create or "university" in attrs or "course" in attrs) and (
            university.status != University.Status.ACTIVE
            or course.department.status != Department.Status.ACTIVE
            or course.status != Course.Status.ACTIVE
        ):
            raise serializers.ValidationError(
                {
                    "course": (
                        "Selected university, department, or course must be ACTIVE."
                    ),
                },
            )
        return course, intake

    def _validate_new_application(self, attrs, student):
        if not (
            student.identity_documents.exists()
            or student.documents.filter(document_category="IDENTITY").exists()
        ):
            raise serializers.ValidationError(
                {
                    "detail": (
                        "At least one Identity Document must be uploaded "
                        "before creating an application."
                    ),
                },
            )
        if "application_status" in attrs and attrs["application_status"] != "draft":
            raise serializers.ValidationError(
                {"application_status": "New applications must start as draft."},
            )
        attrs["application_status"] = "draft"

    def _validate_duplicates(self, student, course, intake, user, actor_agency):
        exclude_pk = self.instance.pk if self.instance else None
        existing_same_student = (
            Application.objects.filter(
                student=student,
                course=course,
                intake__iexact=intake,
            )
            .exclude(pk=exclude_pk)
            .first()
        )
        if existing_same_student:
            error_payload = {
                "detail": (
                    "This student already has an application for this "
                    "course and intake."
                ),
            }
            if user and user.is_authenticated:
                if user.role == "STUDENT" and student.user_id == user.id:
                    error_payload["existing_application_id"] = existing_same_student.id
                elif user.role == "AGENT" and actor_agency:
                    is_linked = StudentAgencyLink.objects.filter(
                        student=student,
                        agency=actor_agency,
                        status=StudentAgencyLink.Status.APPROVED,
                    ).exists()
                    if is_linked:
                        error_payload["existing_application_id"] = (
                            existing_same_student.id
                        )
            raise serializers.ValidationError(error_payload)

        # Layer 2 duplicate check across student profiles sharing identity or email.
        cross_profile_dup = find_cross_profile_duplicate(
            student,
            course,
            intake,
            exclude_app_id=exclude_pk,
        )
        if cross_profile_dup:
            raise serializers.ValidationError(
                {
                    "detail": (
                        "An application already exists for this applicant identity "
                        "or email, course, and intake."
                    ),
                },
            )

    def validate(self, attrs):
        request = self.context.get("request")
        user = getattr(request, "user", None)
        is_create = self.instance is None

        student, actor_agency = self._resolve_actor_for_validate(
            attrs,
            user,
            is_create=is_create,
        )
        course, intake = self._validate_university_course_intake(
            attrs,
            is_create=is_create,
        )
        if is_create:
            self._validate_new_application(attrs, student)

        self._validate_duplicates(student, course, intake, user, actor_agency)

        selected_education_ids = attrs.get("selected_education_ids")
        if selected_education_ids is not None and student is not None:
            requested_ids = {int(item) for item in selected_education_ids}
            valid_count = EducationRecord.objects.filter(
                student=student,
                id__in=requested_ids,
            ).count()
            if valid_count != len(requested_ids):
                raise serializers.ValidationError(
                    {
                        "selected_education_ids": (
                            "One or more selected education records do not exist "
                            "or do not belong to this student."
                        ),
                    },
                )

        return attrs

    def _sync_application_links(
        self,
        application,
        selected_education_ids,
        attachment_items,
    ):
        if selected_education_ids is not None:
            valid_edu_ids = set(
                EducationRecord.objects.filter(
                    student=application.student,
                    id__in=selected_education_ids,
                ).values_list("id", flat=True),
            )
            ApplicationEducationRecord.objects.filter(application=application).exclude(
                education_record_id__in=valid_edu_ids,
            ).delete()
            for edu_id in valid_edu_ids:
                ApplicationEducationRecord.objects.get_or_create(
                    application=application,
                    education_record_id=edu_id,
                )

        if attachment_items is not None:
            kept_doc_ids = set()
            for item in attachment_items:
                doc_id = item.get("document_id") or item.get("document")
                if not doc_id:
                    continue
                doc = (
                    Document.objects.filter(
                        id=doc_id,
                        student=application.student,
                    )
                    .exclude(verification_status=Document.VerificationStatus.REJECTED)
                    .first()
                )
                if not doc:
                    continue
                kept_doc_ids.add(doc.id)
                edu_rec = None
                edu_rec_id = item.get("education_record_id") or item.get(
                    "education_record",
                )
                if edu_rec_id:
                    edu_rec = EducationRecord.objects.filter(
                        id=edu_rec_id,
                        student=application.student,
                    ).first()
                req_key = str(item.get("requirement_key") or "").strip()[:50]
                att, created = ApplicationDocument.objects.get_or_create(
                    application=application,
                    document=doc,
                    defaults={
                        "education_record": edu_rec or doc.education_record,
                        "category": doc.document_category or "",
                        "requirement_key": req_key,
                        "verification_status": doc.verification_status,
                        "verified_by": doc.verified_by,
                        "verified_by_agency": doc.verified_by_agency,
                        "verified_at": doc.verification_date,
                        "review_comments": doc.review_comments or "",
                    },
                )
                if not created and req_key:
                    att.requirement_key = req_key
                    if edu_rec:
                        att.education_record = edu_rec
                    att.save(
                        update_fields=[
                            "requirement_key",
                            "education_record",
                            "updated_at",
                        ],
                    )
            ApplicationDocument.objects.filter(application=application).exclude(
                document_id__in=kept_doc_ids,
            ).delete()
            Document.objects.filter(application=application).exclude(
                id__in=kept_doc_ids,
            ).update(
                application=None,
            )

    def create(self, validated_data):
        selected_education_ids = validated_data.pop("selected_education_ids", None)
        attachment_items = validated_data.pop("attachment_items", None)
        application = super().create(validated_data)
        self._sync_application_links(
            application,
            selected_education_ids,
            attachment_items,
        )
        return application

    def update(self, instance, validated_data):
        selected_education_ids = validated_data.pop("selected_education_ids", None)
        attachment_items = validated_data.pop("attachment_items", None)
        application = super().update(instance, validated_data)
        self._sync_application_links(
            application,
            selected_education_ids,
            attachment_items,
        )
        return application
