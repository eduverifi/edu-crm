
from functools import wraps

from django.contrib.auth.decorators import login_required
from django.shortcuts import redirect

from .models import University


def university_required(view_func):

    @login_required(login_url="universities:login")
    @wraps(view_func)
    def wrapper(request, *args, **kwargs):

        university = University.objects.filter(
            user=request.user,
            status=University.Status.ACTIVE,
        ).first()

        if university is None:
            return redirect("universities:login")

        # Make the logged-in user's own university available
        # to the view.
        request.university = university

        return view_func(request, *args, **kwargs)

    return wrapper
