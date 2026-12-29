from django.urls import path

from .page_views import course_list_page_view

app_name = "course_pages"

urlpatterns = [
    path(
        "",
        course_list_page_view,
        name="list",
    ),
]
