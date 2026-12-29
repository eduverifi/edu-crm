import json

from allauth.account import app_settings as account_app_settings
from allauth.account.forms import LoginForm
from allauth.account.utils import complete_signup
from django.contrib.auth import logout
from django.db import transaction
from django.http import HttpRequest
from django.http import JsonResponse
from django.views.decorators.cache import never_cache
from django.views.decorators.csrf import csrf_protect
from django.views.decorators.http import require_GET
from django.views.decorators.http import require_POST

from educonnect.agencies.models import Agency
from educonnect.agencies.models import ensure_legacy_agency_membership
from educonnect.universities.models import University

from .forms import UserSignupForm


def _json_payload(request: HttpRequest) -> dict:
    try:
        payload = json.loads(request.body)
    except json.JSONDecodeError, UnicodeDecodeError:
        return {}
    return payload if isinstance(payload, dict) else {}


def _form_errors(form) -> dict:
    return {
        field: [item["message"] for item in messages]
        for field, messages in form.errors.get_json_data().items()
    }


def _user_payload(user) -> dict:
    effective_role = "ADMIN" if user.is_superuser else user.role
    payload = {
        "id": user.pk,
        "email": user.email,
        "name": user.name,
        "role": effective_role,
    }
    if effective_role == "AGENT":
        membership = ensure_legacy_agency_membership(user)
        if membership:
            payload["agency_id"] = membership.agency_id
            payload["agency_name"] = membership.agency.name
            payload["agency_invite_code"] = membership.agency.invite_code
            payload["agency_role"] = membership.role
    return payload


@never_cache
@require_GET
def auth_session(request: HttpRequest) -> JsonResponse:
    if not request.user.is_authenticated:
        response = JsonResponse({"authenticated": False})
    else:
        response = JsonResponse(
            {
                "authenticated": True,
                "user": _user_payload(request.user),
            },
        )
    response["Cache-Control"] = "no-store, no-cache, must-revalidate, max-age=0"
    return response


@csrf_protect
@require_POST
def auth_login(request: HttpRequest) -> JsonResponse:
    payload = _json_payload(request)
    form = LoginForm(
        data={
            "login": payload.get("email", ""),
            "password": payload.get("password", ""),
        },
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
            {"detail": "Could not establish an authenticated session."},
            status=403,
        )

    user = request.user
    if user.role == user.Role.UNIVERSITY:
        uni = University.objects.filter(user=user).first()
        if not uni or uni.status != University.Status.ACTIVE:
            logout(request)
            return JsonResponse(
                {
                    "detail": (
                        "University account is pending or suspended. Contact Admin."
                    ),
                },
                status=403,
            )
    elif user.role == user.Role.AGENT:
        membership = ensure_legacy_agency_membership(user)
        if (
            not membership
            or not membership.is_active
            or membership.agency.status != Agency.Status.ACTIVE
        ):
            logout(request)
            return JsonResponse(
                {"detail": "Agency account is suspended or member access is inactive."},
                status=403,
            )

    return JsonResponse(
        {
            "detail": "Signed in successfully.",
            "user": _user_payload(user),
        },
    )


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
            "user": _user_payload(user) if request.user.is_authenticated else None,
        },
        status=201,
    )


@csrf_protect
@require_POST
def auth_logout(request: HttpRequest) -> JsonResponse:
    logout(request)
    return JsonResponse({"detail": "Signed out successfully."})
