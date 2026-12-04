from datetime import date

from django.test import TestCase
from rest_framework.test import APIClient

from educonnect.courses.models import Course
from educonnect.departments.models import Department
from educonnect.students.models import Student
from educonnect.universities.models import University
from educonnect.users.models import User

from .models import Application, ApplicationStatusHistory


class ApplicationAPITests(TestCase):
    def setUp(self):
        self.agent = User.objects.create_user(
            email="agent@example.com",
            password="test-password",
            role=User.Role.AGENT,
            name="Agent User",
        )
        self.student_user = User.objects.create_user(
            email="student@example.com",
            password="test-password",
            role=User.Role.STUDENT,
            name="Student One",
        )
        self.student = Student.objects.create(
            user=self.student_user,
            first_name="Student",
            last_name="One",
        )
        self.other_student = Student.objects.create(first_name="Other", last_name="Student")

        self.uni_user = User.objects.create_user(
            email="uni1@example.com",
            password="test-password",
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
            code="CS",
            status=Department.Status.ACTIVE,
        )
        self.course = Course.objects.create(
            department=self.department,
            course_name="BSc Computer Science",
            seat_available=25,
            application_start_date=date(2026, 1, 1),
            application_end_date=date(2026, 12, 31),
            status=Course.Status.ACTIVE,
        )

        self.other_uni_user = User.objects.create_user(
            email="uni2@example.com",
            password="test-password",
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
        self.other_course = Course.objects.create(
            department=self.other_department,
            course_name="MBA",
            seat_available=15,
            application_start_date=date(2026, 1, 1),
            application_end_date=date(2026, 12, 31),
            status=Course.Status.ACTIVE,
        )

        self.own_application = Application.objects.create(
            student=self.student,
            university=self.university,
            course=self.course,
            application_number="APP-OWN",
            intake="September 2026",
        )
        self.other_application = Application.objects.create(
            student=self.other_student,
            university=self.other_university,
            course=self.other_course,
            application_number="APP-OTHER",
            intake="January 2027",
        )
        self.client = APIClient()

    def test_student_only_sees_their_own_applications(self):
        self.client.force_authenticate(self.student_user)
        response = self.client.get("/api/applications/")
        self.assertEqual(response.status_code, 200)
        self.assertEqual([item["id"] for item in response.data], [self.own_application.id])

    def test_student_cannot_create_or_change_application_status(self):
        self.client.force_authenticate(self.student_user)
        create_response = self.client.post(
            "/api/applications/",
            {
                "student": self.student.id,
                "university": self.university.id,
                "course": self.course.course_id,
                "intake": "September 2027",
            },
            format="json",
        )
        update_response = self.client.patch(
            f"/api/applications/{self.own_application.id}/status/",
            {"new_status": "submitted"},
            format="json",
        )
        self.assertEqual(create_response.status_code, 403)
        self.assertEqual(update_response.status_code, 403)

    def test_student_cannot_read_another_students_status_history(self):
        self.client.force_authenticate(self.student_user)
        response = self.client.get(f"/api/applications/{self.other_application.id}/history/")
        self.assertEqual(response.status_code, 404)

    def test_agent_can_create_application_with_auto_number(self):
        self.client.force_authenticate(self.agent)
        response = self.client.post(
            "/api/applications/",
            {
                "student": self.student.id,
                "university": self.other_university.id,
                "course": self.other_course.course_id,
                "intake": "January 2027",
                "application_status": "ready",
                "submission_method": "PORTAL",
            },
            format="json",
        )
        self.assertEqual(response.status_code, 201)
        self.assertTrue(response.data["application_number"].startswith("APP-"))
        self.assertEqual(response.data["student_name"], "Student One")
        self.assertEqual(response.data["university_name"], "Beta University")
        self.assertEqual(response.data["course_name"], "MBA")

    def test_rejects_course_not_belonging_to_selected_university(self):
        self.client.force_authenticate(self.agent)
        response = self.client.post(
            "/api/applications/",
            {
                "student": self.student.id,
                "university": self.university.id,
                "course": self.other_course.course_id,
                "intake": "May 2027",
            },
            format="json",
        )
        self.assertEqual(response.status_code, 400)
        self.assertIn("course", response.data)

    def test_rejects_duplicate_student_course_intake(self):
        self.client.force_authenticate(self.agent)
        response = self.client.post(
            "/api/applications/",
            {
                "student": self.student.id,
                "university": self.university.id,
                "course": self.course.course_id,
                "intake": "September 2026",
            },
            format="json",
        )
        self.assertEqual(response.status_code, 400)

    def test_agent_can_retrieve_and_update_application_details(self):
        self.client.force_authenticate(self.agent)
        get_response = self.client.get(f"/api/applications/{self.own_application.id}/")
        self.assertEqual(get_response.status_code, 200)

        patch_response = self.client.patch(
            f"/api/applications/{self.own_application.id}/",
            {
                "submission_method": "PORTAL",
                "external_reference": "EXT-9988",
                "submission_date": "2026-06-01",
                "notes": "Submitted online",
            },
            format="json",
        )
        self.assertEqual(patch_response.status_code, 200)
        self.assertEqual(patch_response.data["external_reference"], "EXT-9988")
        self.assertEqual(patch_response.data["submission_method"], "PORTAL")

    def test_status_update_records_history_and_changed_by(self):
        self.client.force_authenticate(self.agent)
        response = self.client.patch(
            f"/api/applications/{self.own_application.id}/status/",
            {"new_status": "submitted", "remarks": "Sent to university"},
            format="json",
        )
        self.assertEqual(response.status_code, 200)
        history = ApplicationStatusHistory.objects.filter(application=self.own_application).first()
        self.assertIsNotNone(history)
        self.assertEqual(history.previous_status, "draft")
        self.assertEqual(history.new_status, "submitted")
        self.assertEqual(history.changed_by, self.agent)

    def test_university_can_view_and_review_own_applications_only(self):
        self.client.force_authenticate(self.uni_user)
        list_response = self.client.get("/api/applications/")
        self.assertEqual(list_response.status_code, 200)
        self.assertEqual([item["id"] for item in list_response.data], [self.own_application.id])

        review_response = self.client.patch(
            f"/api/applications/{self.own_application.id}/status/",
            {"new_status": "accepted", "remarks": "Offer issued"},
            format="json",
        )
        self.assertEqual(review_response.status_code, 200)
        self.assertEqual(review_response.data["application_status"], "accepted")

        other_review = self.client.patch(
            f"/api/applications/{self.other_application.id}/status/",
            {"new_status": "accepted"},
            format="json",
        )
        self.assertEqual(other_review.status_code, 404)

    def test_catalog_endpoints_return_active_universities_and_filtered_courses(self):
        self.client.force_authenticate(self.agent)
        uni_res = self.client.get("/api/applications/catalog/universities/")
        self.assertEqual(uni_res.status_code, 200)
        self.assertEqual(len(uni_res.data), 2)

        course_res = self.client.get(
            f"/api/applications/catalog/courses/?university={self.university.id}",
        )
        self.assertEqual(course_res.status_code, 200)
        self.assertEqual([c["course_id"] for c in course_res.data], [self.course.course_id])
