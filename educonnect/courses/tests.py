from datetime import date
from http import HTTPStatus

from django.test import TestCase
from rest_framework.test import APIClient

from educonnect.departments.models import Department
from educonnect.universities.models import University
from educonnect.users.models import User

from .models import Course

TEST_PASSWORD = "test-password"  # noqa: S105
EXPECTED_COURSE_DURATION_YEARS = 4
UPDATED_COURSE_DURATION_MONTHS = 18
UPDATED_SEAT_AVAILABLE = 45


class CourseAPITests(TestCase):
    def setUp(self):
        self.uni_user = User.objects.create_user(
            email="uni1@example.com",
            password=TEST_PASSWORD,
            role=User.Role.UNIVERSITY,
            name="Uni One",
        )
        self.university = University.objects.create(
            user=self.uni_user,
            name="Alpha University",
            status=University.Status.ACTIVE,
        )
        self.department = Department.objects.create(
            university=self.university,
            name="Computer Science",
            code="CSE",
            status=Department.Status.ACTIVE,
        )
        self.second_department = Department.objects.create(
            university=self.university,
            name="Data Science",
            code="DS",
            status=Department.Status.ACTIVE,
        )

        self.other_uni_user = User.objects.create_user(
            email="uni2@example.com",
            password=TEST_PASSWORD,
            role=User.Role.UNIVERSITY,
            name="Uni Two",
        )
        self.other_university = University.objects.create(
            user=self.other_uni_user,
            name="Beta University",
            status=University.Status.ACTIVE,
        )
        self.other_department = Department.objects.create(
            university=self.other_university,
            name="Business",
            code="BUS",
            status=Department.Status.ACTIVE,
        )

        self.student_user = User.objects.create_user(
            email="student@example.com",
            password=TEST_PASSWORD,
            role=User.Role.STUDENT,
            name="Student One",
        )

        # Existing legacy-style course without new optional fields populated
        self.legacy_course = Course.objects.create(
            department=self.department,
            course_name="Legacy Diploma",
            course_details="Legacy details",
            seat_available=20,
            application_start_date=date(2026, 1, 1),
            application_end_date=date(2026, 12, 31),
        )
        self.other_course = Course.objects.create(
            department=self.other_department,
            course_code="BUS101",
            course_name="BBA",
            qualification_level=Course.QualificationLevel.UNDERGRADUATE,
            seat_available=30,
            application_start_date=date(2026, 1, 1),
            application_end_date=date(2026, 12, 31),
        )
        self.client = APIClient()

    def test_create_course_with_basic_information_fields(self):
        self.client.force_authenticate(self.uni_user)
        payload = {
            "department_id": self.department.id,
            "course_code": "CSE101",
            "course_name": "B.Tech Computer Science",
            "qualification_level": Course.QualificationLevel.UNDERGRADUATE,
            "degree_type": "Bachelor of Technology",
            "course_duration": 4,
            "duration_unit": Course.DurationUnit.YEARS,
            "study_mode": Course.StudyMode.FULL_TIME,
            "delivery_mode": Course.DeliveryMode.ON_CAMPUS,
            "medium_of_instruction": "English",
            "course_description": "Four-year undergraduate engineering degree.",
            "seat_available": 60,
            "application_start_date": "2026-03-01",
            "application_end_date": "2026-06-30",
        }
        response = self.client.post("/api/courses/", payload, format="json")
        assert response.status_code == HTTPStatus.CREATED
        assert response.data["course_code"] == "CSE101"
        assert response.data["course_name"] == "B.Tech Computer Science"
        assert response.data["qualification_level"] == "Undergraduate"
        assert response.data["degree_type"] == "Bachelor of Technology"
        assert response.data["course_duration"] == EXPECTED_COURSE_DURATION_YEARS
        assert response.data["duration_unit"] == "Years"
        assert response.data["study_mode"] == "Full-time"
        assert response.data["delivery_mode"] == "On-campus"
        assert response.data["medium_of_instruction"] == "English"
        assert (
            response.data["course_description"]
            == "Four-year undergraduate engineering degree."
        )

    def test_legacy_course_creation_and_listing_compatibility(self):
        self.client.force_authenticate(self.uni_user)
        create_res = self.client.post(
            "/api/courses/",
            {
                "department_id": self.department.id,
                "course_name": "Certificate in AI",
                "course_details": "Introductory certificate",
                "seat_available": 15,
                "application_start_date": "2026-04-01",
                "application_end_date": "2026-05-31",
            },
            format="json",
        )
        assert create_res.status_code == HTTPStatus.CREATED
        assert create_res.data["course_code"] == ""
        assert create_res.data["course_duration"] is None

        list_res = self.client.get("/api/courses/")
        assert list_res.status_code == HTTPStatus.OK
        returned_ids = {item["course_id"] for item in list_res.data}
        assert self.legacy_course.course_id in returned_ids
        assert create_res.data["course_id"] in returned_ids
        assert self.other_course.course_id not in returned_ids

    def test_update_course_preserves_and_updates_fields(self):
        self.client.force_authenticate(self.uni_user)
        res = self.client.patch(
            f"/api/courses/{self.legacy_course.course_id}/",
            {
                "course_code": "DIP201",
                "qualification_level": Course.QualificationLevel.DIPLOMA,
                "degree_type": "Diploma in Engineering",
                "course_duration": 18,
                "duration_unit": Course.DurationUnit.MONTHS,
                "study_mode": Course.StudyMode.PART_TIME,
                "delivery_mode": Course.DeliveryMode.HYBRID,
                "medium_of_instruction": "English",
                "course_description": "Updated description",
            },
            format="json",
        )
        assert res.status_code == HTTPStatus.OK
        assert res.data["course_code"] == "DIP201"
        assert res.data["course_duration"] == UPDATED_COURSE_DURATION_MONTHS
        assert res.data["duration_unit"] == "Months"

        # Partial update on unrelated field keeps course_code intact
        seat_res = self.client.patch(
            f"/api/courses/{self.legacy_course.course_id}/",
            {"seat_available": UPDATED_SEAT_AVAILABLE},
            format="json",
        )
        assert seat_res.status_code == HTTPStatus.OK
        assert seat_res.data["seat_available"] == UPDATED_SEAT_AVAILABLE
        assert seat_res.data["course_code"] == "DIP201"

    def test_duplicate_course_code_checked_within_department_when_supplied(self):
        Course.objects.create(
            department=self.department,
            course_code="CSE101",
            course_name="Existing Course",
            seat_available=10,
            application_start_date=date(2026, 1, 1),
            application_end_date=date(2026, 12, 31),
        )
        self.client.force_authenticate(self.uni_user)

        # Case-insensitive duplicate in same department must fail
        dup_res = self.client.post(
            "/api/courses/",
            {
                "department_id": self.department.id,
                "course_code": " cse101 ",
                "course_name": "Duplicate Code Course",
                "seat_available": 10,
                "application_start_date": "2026-01-01",
                "application_end_date": "2026-12-31",
            },
            format="json",
        )
        assert dup_res.status_code == HTTPStatus.BAD_REQUEST
        assert "course_code" in dup_res.data

        # Same course_code in a different department is allowed
        other_dept_res = self.client.post(
            "/api/courses/",
            {
                "department_id": self.second_department.id,
                "course_code": "CSE101",
                "course_name": "Data Science Foundations",
                "seat_available": 25,
                "application_start_date": "2026-01-01",
                "application_end_date": "2026-12-31",
            },
            format="json",
        )
        assert other_dept_res.status_code == HTTPStatus.CREATED

        # Multiple blank course codes in the same department are allowed
        blank_res = self.client.post(
            "/api/courses/",
            {
                "department_id": self.department.id,
                "course_code": "",
                "course_name": "No Code Course",
                "seat_available": 10,
                "application_start_date": "2026-01-01",
                "application_end_date": "2026-12-31",
            },
            format="json",
        )
        assert blank_res.status_code == HTTPStatus.CREATED

    def test_duration_and_date_validation(self):
        self.client.force_authenticate(self.uni_user)

        bad_duration = self.client.post(
            "/api/courses/",
            {
                "department_id": self.department.id,
                "course_name": "Invalid Duration",
                "course_duration": 0,
                "duration_unit": Course.DurationUnit.YEARS,
                "seat_available": 10,
                "application_start_date": "2026-01-01",
                "application_end_date": "2026-12-31",
            },
            format="json",
        )
        assert bad_duration.status_code == HTTPStatus.BAD_REQUEST
        assert "course_duration" in bad_duration.data

        missing_unit = self.client.post(
            "/api/courses/",
            {
                "department_id": self.department.id,
                "course_name": "Missing Unit",
                "course_duration": 3,
                "seat_available": 10,
                "application_start_date": "2026-01-01",
                "application_end_date": "2026-12-31",
            },
            format="json",
        )
        assert missing_unit.status_code == HTTPStatus.BAD_REQUEST
        assert "duration_unit" in missing_unit.data

        bad_dates = self.client.post(
            "/api/courses/",
            {
                "department_id": self.department.id,
                "course_name": "Invalid Dates",
                "seat_available": 10,
                "application_start_date": "2026-06-01",
                "application_end_date": "2026-05-01",
            },
            format="json",
        )
        assert bad_dates.status_code == HTTPStatus.BAD_REQUEST
        assert "application_end_date" in bad_dates.data

    def test_ownership_and_permissions_enforced(self):
        self.client.force_authenticate(self.uni_user)

        # Cannot create course under another university's department
        create_other = self.client.post(
            "/api/courses/",
            {
                "department_id": self.other_department.id,
                "course_name": "Unauthorized Course",
                "seat_available": 10,
                "application_start_date": "2026-01-01",
                "application_end_date": "2026-12-31",
            },
            format="json",
        )
        assert create_other.status_code == HTTPStatus.BAD_REQUEST
        assert "department_id" in create_other.data

        # Cannot retrieve, update, or toggle another university's course
        assert (
            self.client.get(f"/api/courses/{self.other_course.course_id}/").status_code
            == HTTPStatus.NOT_FOUND
        )
        assert (
            self.client.patch(
                f"/api/courses/{self.other_course.course_id}/",
                {"course_name": "Hijacked"},
                format="json",
            ).status_code
            == HTTPStatus.NOT_FOUND
        )
        assert (
            self.client.patch(
                f"/api/courses/{self.other_course.course_id}/toggle-status/",
            ).status_code
            == HTTPStatus.NOT_FOUND
        )

        # Non-university user is forbidden
        self.client.force_authenticate(self.student_user)
        assert self.client.get("/api/courses/").status_code == HTTPStatus.FORBIDDEN

    def test_course_intake_auto_populated_from_start_date_and_overridable(self):
        self.client.force_authenticate(self.uni_user)
        auto_res = self.client.post(
            "/api/courses/",
            {
                "department_id": self.department.id,
                "course_name": "Auto Intake Course",
                "seat_available": 10,
                "application_start_date": "2027-01-15",
                "application_end_date": "2027-03-30",
            },
            format="json",
        )
        assert auto_res.status_code == HTTPStatus.CREATED
        assert auto_res.data["intake"] == "January 2027"

        custom_res = self.client.post(
            "/api/courses/",
            {
                "department_id": self.department.id,
                "course_name": "Custom Intake Course",
                "seat_available": 10,
                "application_start_date": "2026-12-01",
                "application_end_date": "2027-02-01",
                "intake": "Spring 2027",
            },
            format="json",
        )
        assert custom_res.status_code == HTTPStatus.CREATED
        assert custom_res.data["intake"] == "Spring 2027"
