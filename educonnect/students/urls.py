from rest_framework.routers import DefaultRouter

from .views import EducationRecordViewSet
from .views import EnglishTestViewSet
from .views import StudentAgencyLinkViewSet
from .views import StudentIdentityViewSet
from .views import StudentViewSet
from .views import WorkExperienceViewSet

router = DefaultRouter()

router.register("students", StudentViewSet, basename="student")
router.register("agency-links", StudentAgencyLinkViewSet, basename="agency-link")
router.register("identities", StudentIdentityViewSet, basename="student-identity")
router.register("english-tests", EnglishTestViewSet, basename="english-test")
router.register("education", EducationRecordViewSet, basename="education")
router.register("work-experience", WorkExperienceViewSet, basename="work-experience")

urlpatterns = router.urls
