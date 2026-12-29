from django import forms

from .models import University


class UniversityLoginForm(forms.Form):
    email = forms.EmailField(
        label="University Email",
        widget=forms.EmailInput(
            attrs={
                "class": "form-control",
                "placeholder": "Enter university email",
                "autocomplete": "username",
                "autofocus": True,
            },
        ),
    )

    password = forms.CharField(
        label="Password",
        widget=forms.PasswordInput(
            attrs={
                "class": "form-control",
                "placeholder": "Enter your password",
                "autocomplete": "current-password",
            },
        ),
    )


class UniversityProfileForm(forms.ModelForm):
    class Meta:
        model = University

        fields = [
            "name",
            "official_email",
            "phone_number",
            "website",
            "description",
            "country",
            "state",
            "city",
            "address_line_1",
            "address_line_2",
            "postal_code",
            "registration_number",
        ]

        widgets = {
            "name": forms.TextInput(
                attrs={"class": "form-control"},
            ),
            "official_email": forms.EmailInput(
                attrs={"class": "form-control"},
            ),
            "phone_number": forms.TextInput(
                attrs={"class": "form-control"},
            ),
            "website": forms.URLInput(
                attrs={"class": "form-control"},
            ),
            "description": forms.Textarea(
                attrs={"class": "form-control", "rows": 4},
            ),
            "country": forms.TextInput(
                attrs={"class": "form-control"},
            ),
            "state": forms.TextInput(
                attrs={"class": "form-control"},
            ),
            "city": forms.TextInput(
                attrs={"class": "form-control"},
            ),
            "address_line_1": forms.TextInput(
                attrs={"class": "form-control"},
            ),
            "address_line_2": forms.TextInput(
                attrs={"class": "form-control"},
            ),
            "postal_code": forms.TextInput(
                attrs={"class": "form-control"},
            ),
            "registration_number": forms.TextInput(
                attrs={"class": "form-control"},
            ),
        }
