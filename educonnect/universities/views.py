from django.contrib import messages
from django.contrib.auth import authenticate
from django.contrib.auth import login
from django.contrib.auth import logout
from django.contrib.auth.decorators import login_required
from django.shortcuts import redirect
from django.shortcuts import render
from django.views.decorators.http import require_POST

from .decorators import university_required
from .forms import UniversityLoginForm
from .forms import UniversityProfileForm
from .models import University


def university_login_view(request):

    # If an active university is already logged in,
    # redirect it to its dashboard.
    if request.user.is_authenticated:
        university = University.objects.filter(
            user=request.user,
            status=University.Status.ACTIVE,
        ).first()

        if university:
            return redirect("universities:dashboard")

    form = UniversityLoginForm()

    if request.method == "POST":
        form = UniversityLoginForm(request.POST)

        if form.is_valid():
            email = form.cleaned_data["email"]
            password = form.cleaned_data["password"]

            # Verify email and password using Django authentication.
            user = authenticate(
                request,
                username=email,
                password=password,
            )

            if user is not None:
                # Check whether this user belongs to an active university.
                university = University.objects.filter(
                    user=user,
                    status=University.Status.ACTIVE,
                ).first()

                if university:
                    login(request, user)
                    return redirect("universities:dashboard")

            form.add_error(
                None,
                "Invalid credentials or university account is not active.",
            )

    return render(
        request,
        "universities/login.html",
        {"form": form},
    )


@login_required(login_url="universities:login")
@university_required
def university_dashboard_view(request):

    university = request.university

    return render(
        request,
        "universities/dashboard.html",
        {"university": university},
    )


@login_required(login_url="universities:login")
@require_POST
def university_logout_view(request):
    logout(request)
    return redirect("universities:login")


@university_required
def university_profile_view(request):

    university = request.university

    if request.method == "POST":
        form = UniversityProfileForm(
            request.POST,
            instance=university,
        )

        if form.is_valid():
            form.save()

            messages.success(
                request,
                "University profile updated successfully!",
            )

            return redirect("universities:profile")

    else:
        form = UniversityProfileForm(instance=university)

    return render(
        request,
        "universities/profile.html",
        {
            "form": form,
            "university": university,
        },
    )
