from allauth.account.forms import SignupForm
from allauth.socialaccount.forms import SignupForm as SocialSignupForm
from django import forms
from django.contrib.auth import forms as admin_forms
from django.forms import EmailField
from django.utils import timezone
from django.utils.translation import gettext_lazy as _

from educonnect.agencies.models import Agency
from educonnect.agencies.models import normalize_invite_code
from educonnect.students.models import Student
from educonnect.students.models import StudentAgencyLink

from .models import User


class UserAdminChangeForm(admin_forms.UserChangeForm):
    class Meta(admin_forms.UserChangeForm.Meta):
        model = User
        field_classes = {"email": EmailField}


class UserAdminCreationForm(admin_forms.AdminUserCreationForm):
    """
    Form for User Creation in the Admin Area.
    To change user signup, see UserSignupForm and UserSocialSignupForm.
    """

    class Meta(admin_forms.UserCreationForm.Meta):
        model = User
        fields = ("email",)
        field_classes = {"email": EmailField}
        error_messages = {
            "email": {"unique": _("This email has already been taken.")},
        }


class UserSignupForm(SignupForm):
    """
    Form that will be rendered on a user sign up section/screen.
    Default fields will be added automatically.
    Check UserSocialSignupForm for accounts created from social.
    """

    first_name = forms.CharField(max_length=100)
    last_name = forms.CharField(max_length=100, required=False)
    invite_code = forms.CharField(max_length=20, required=False)

    field_order = [
        "first_name",
        "last_name",
        "email",
        "invite_code",
        "password1",
        "password2",
    ]

    def clean_invite_code(self):
        raw_code = self.cleaned_data.get("invite_code", "")
        code = normalize_invite_code(raw_code)
        self._matched_agency = None
        if not code:
            return ""
        agency = Agency.objects.filter(
            invite_code__iexact=code,
            status=Agency.Status.ACTIVE,
        ).first()
        if not agency:
            msg = "Invalid or inactive agency invite code."
            raise forms.ValidationError(msg)
        self._matched_agency = agency
        return code

    def custom_signup(self, request, user):
        super().custom_signup(request, user)
        first_name = self.cleaned_data["first_name"].strip()
        last_name = self.cleaned_data["last_name"].strip()

        user.name = " ".join(part for part in (first_name, last_name) if part)
        user.role = User.Role.STUDENT
        user.save(update_fields=["name", "role"])
        student = Student.objects.create(
            user=user,
            first_name=first_name,
            last_name=last_name,
            email_address=user.email,
        )
        matched_agency = getattr(self, "_matched_agency", None)
        if matched_agency is not None:
            StudentAgencyLink.objects.create(
                student=student,
                agency=matched_agency,
                status=StudentAgencyLink.Status.APPROVED,
                initiated_by=user,
                responded_at=timezone.now(),
            )


class UserSocialSignupForm(SocialSignupForm):
    """
    Renders the form when user has signed up using social accounts.
    Default fields will be added automatically.
    See UserSignupForm otherwise.
    """
