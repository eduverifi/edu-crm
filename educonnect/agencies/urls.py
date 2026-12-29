from django.urls import path
from rest_framework.routers import DefaultRouter

from .views import AgencyMeAPIView
from .views import AgencyMemberViewSet

router = DefaultRouter()
router.register("members", AgencyMemberViewSet, basename="agency-member")

urlpatterns = [
    path("me/", AgencyMeAPIView.as_view(), name="agency-me"),
    *router.urls,
]
