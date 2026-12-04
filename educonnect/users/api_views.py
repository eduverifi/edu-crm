import json

from allauth.account import app_settings as account_app_settings
from allauth.account.forms import LoginForm
from allauth.account.utils import complete_signup
from django.contrib.auth import logout
from django.db import transaction
from django.http import HttpRequest
from django.http import JsonResponse
from django.views.decorators.csrf import csrf_protect
from django.views.decorators.http import require_GET
from django.views.decorators.http import require_POST
from educonnect.universities.models import University
from .forms import UserSignupForm


def _json_payload(request: HttpRequest) -> dict:
    try:
        payload = json.loads(request.body)
    except (json.JSONDecodeError, UnicodeDecodeError):
        return {}
    return payload if isinstance(payload, dict) else {}


def _form_errors(form) -> dict:
    return {
        field: [item["message"] for item in messages]
        for field, messages in form.errors.get_json_data().items()
    }


@require_GET
def auth_session(request: HttpRequest) -> JsonResponse:
    if not request.user.is_authenticated:
        return JsonResponse({"authenticated": False})

    user = request.user
    return JsonResponse(
        {
            "authenticated": True,
            "user": {
                "id": user.pk,
                "email": user.email,
                "name": user.name,
                "role": user.role,
            },
        },
    )


@csrf_protect
@require_POST
def auth_login(request: HttpRequest) -> JsonResponse:
    payload = _json_payload(request)
    form = LoginForm(
        data={"login": payload.get("email", ""), "password": payload.get("password", "")},
        request=request,
    )
    if not form.is_valid():
        return JsonResponse(
            {
                "detail": "Sign-in failed. Check your email and password.",
                "errors": _form_errors(form),
            },
            status=400,
        )

    form.login(request, redirect_url="/")
    if not request.user.is_authenticated:
        return JsonResponse(
            {
                "detail": "Could not establish an authenticated session.",
            },
            status=403,
        )
    return JsonResponse({"detail": "Signed in successfully."})


@csrf_protect
@require_POST
def auth_signup(request: HttpRequest) -> JsonResponse:
    form = UserSignupForm(data=_json_payload(request))
    if not form.is_valid():
        return JsonResponse(
            {
                "detail": "Please correct the highlighted sign-up fields.",
                "errors": _form_errors(form),
            },
            status=400,
        )

    with transaction.atomic():
        user, immediate_response = form.try_save(request)
        if immediate_response is not None:
            return JsonResponse(
                {
                    "detail": (
                        "If the details are eligible, the account can be used "
                        "to sign in."
                    ),
                },
                status=202,
            )
        complete_signup(
            request,
            user=user,
            email_verification=account_app_settings.EMAIL_VERIFICATION,
            success_url="/",
        )

    return JsonResponse(
        {
            "detail": "Your account has been created and is ready to use.",
            "email": user.email,
            "authenticated": request.user.is_authenticated,
        },
        status=201,
    )


@csrf_protect
@require_POST
def auth_logout(request: HttpRequest) -> JsonResponse:
    logout(request)
    return JsonResponse({"detail": "Signed out successfully."})
@require_GET
def auth_session(request: HttpRequest) -> JsonResponse:
    if not request.user.is_authenticated:
        return JsonResponse({"authenticated": False})

    user = request.user
    effective_role = "ADMIN" if user.is_superuser else user.role
    return JsonResponse(
        {
            "authenticated": True,
            "user": {
                "id": user.pk,
                "email": user.email,
                "name": user.name,
                "role": effective_role,
            },
        },
    )


@csrf_protect
@require_POST
def auth_login(request: HttpRequest) -> JsonResponse:
    payload = _json_payload(request)
    form = LoginForm(
        data={"login": payload.get("email", ""), "password": payload.get("password", "")},
        request=request,
    )
    if not form.is_valid():
        return JsonResponse(
            {
                "detail": "Sign-in failed. Check your email and password.",
                "errors": _form_errors(form),
            },
            status=400,
        )

    form.login(request, redirect_url="/")
    if not request.user.is_authenticated:
        return JsonResponse(
            {
                "detail": "Could not establish an authenticated session.",
            },
            status=403,
        )

    user = request.user
    if user.role == user.Role.UNIVERSITY:
        uni = University.objects.filter(user=user).first()
        if not uni or uni.status != University.Status.ACTIVE:
            logout(request)
            return JsonResponse(
                {"detail": "University account is pending or suspended. Contact Admin."},
                status=403,
            )

    effective_role = "ADMIN" if user.is_superuser else user.role
    return JsonResponse(
        {
            "detail": "Signed in successfully.",
            "user": {
                "id": user.pk,
                "email": user.email,
                "name": user.name,
                "role": effective_role,
            },
        },
    )