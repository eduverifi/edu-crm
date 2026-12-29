from django.urls import path

from .views import department_create_view
from .views import department_list_view
from .views import department_toggle_status_view
from .views import department_update_view

app_name = "departments"

urlpatterns = [
    path(
        "",
        department_list_view,
        name="list",
    ),
    path(
        "add/",
        department_create_view,
        name="create",
    ),
    path(
        "<int:pk>/edit/",
        department_update_view,
        name="update",
    ),
    path(
        "<int:pk>/toggle-status/",
        department_toggle_status_view,
        name="toggle_status",
    ),
]
