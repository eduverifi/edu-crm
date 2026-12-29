from django.urls import path
from rest_framework.routers import DefaultRouter

from .views import AdminAgentViewSet
from .views import AdminDashboardSummaryView
from .views import AdminUniversityViewSet

router = DefaultRouter()
router.register("universities", AdminUniversityViewSet, basename="admin-university")
router.register("agencies", AdminAgentViewSet, basename="admin-agency")
router.register("agents", AdminAgentViewSet, basename="admin-agent")

urlpatterns = [
    path("summary/", AdminDashboardSummaryView.as_view(), name="admin-summary"),
    *router.urls,
]
