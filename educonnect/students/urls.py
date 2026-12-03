
from rest_framework.routers import DefaultRouter
from .views import (
    StudentViewSet,
    StudentIdentityViewSet,
    EnglishTestViewSet,
    EducationRecordViewSet,
    WorkExperienceViewSet,
)

router = DefaultRouter()

router.register("students", StudentViewSet, basename="student")
router.register("identities", StudentIdentityViewSet, basename="student-identity")
router.register("english-tests", EnglishTestViewSet, basename="english-test")
router.register("education", EducationRecordViewSet, basename="education")
router.register("work-experience", WorkExperienceViewSet, basename="work-experience")

urlpatterns = router.urls

