from django.contrib import messages
from django.shortcuts import get_object_or_404
from django.shortcuts import redirect
from django.shortcuts import render
from django.views.decorators.http import require_POST

from educonnect.universities.decorators import university_required

from .forms import DepartmentForm
from .models import Department


@university_required
def department_create_view(request):

    if request.method == "POST":
        form = DepartmentForm(request.POST)

        if form.is_valid():
            name = form.cleaned_data["name"]
            code = form.cleaned_data["code"]

            # Check duplicate department names
            if Department.objects.filter(
                university=request.university,
                name__iexact=name,
            ).exists():
                form.add_error(
                    "name",
                    "This department already exists.",
                )

            # Check duplicate department codes
            elif Department.objects.filter(
                university=request.university,
                code__iexact=code,
            ).exists():
                form.add_error(
                    "code",
                    "This department code already exists.",
                )

            else:
                department = form.save(commit=False)

                # Automatically assign the logged-in university
                department.university = request.university
                department.save()

                messages.success(
                    request,
                    "Department created successfully!",
                )

                return redirect("departments:create")

    else:
        form = DepartmentForm()

    return render(
        request,
        "departments/department_form.html",
        {
            "form": form,
            "page_title": "Add Department",
        },
    )


@university_required
def department_list_view(request):

    departments = Department.objects.filter(
        university=request.university,
    ).order_by("name")

    return render(
        request,
        "departments/department_list.html",
        {
            "departments": departments,
            "university": request.university,
        },
    )


@university_required
def department_update_view(request, pk):

    department = get_object_or_404(
        Department,
        pk=pk,
        university=request.university,
    )

    if request.method == "POST":
        form = DepartmentForm(
            request.POST,
            instance=department,
        )

        if form.is_valid():
            name = form.cleaned_data["name"]
            code = form.cleaned_data["code"]

            if (
                Department.objects.filter(
                    university=request.university,
                    name__iexact=name,
                )
                .exclude(pk=department.pk)
                .exists()
            ):
                form.add_error(
                    "name",
                    "This department name already exists.",
                )

            elif (
                Department.objects.filter(
                    university=request.university,
                    code__iexact=code,
                )
                .exclude(pk=department.pk)
                .exists()
            ):
                form.add_error(
                    "code",
                    "This department code already exists.",
                )

            else:
                form.save()

                messages.success(
                    request,
                    "Department updated successfully!",
                )

                return redirect("departments:list")

    else:
        form = DepartmentForm(instance=department)

    return render(
        request,
        "departments/department_form.html",
        {
            "form": form,
            "page_title": "Edit Department",
            "department": department,
        },
    )


@university_required
@require_POST
def department_toggle_status_view(request, pk):

    department = get_object_or_404(
        Department,
        pk=pk,
        university=request.university,
    )

    if department.status == Department.Status.ACTIVE:
        department.status = Department.Status.INACTIVE
        message = "Department deactivated successfully!"

    else:
        department.status = Department.Status.ACTIVE
        message = "Department activated successfully!"

    department.save(update_fields=["status", "updated_at"])

    messages.success(request, message)

    return redirect("departments:list")
