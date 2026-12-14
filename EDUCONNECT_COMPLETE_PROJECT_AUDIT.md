# EDUCONNECT – Complete Project Audit Report

**Audit Date:** 2026-12-14  
**Project Root:** `D:\EDUCONNECT`  
**Stack:** Python 3.14 / Django 6.0.10 / Django REST Framework / PostgreSQL / React 19 / Vite 8 / Docker (Cookiecutter Django)  
**Scope:** Full-stack read-only technical audit across backend, frontend, database, APIs, security, infrastructure, and automated tests.

---

## 1. Executive Summary

EDUCONNECT is a Cookiecutter Django + React (Vite) multi-stakeholder Education Agent CRM connecting **Administrators (`ADMIN`)**, **Education Agents (`AGENT`)**, **Students (`STUDENT`)**, and **Universities (`UNIVERSITY`)**.

### Key Audit Findings

| Area | Current State | Critical Observations |
|---|---|---|
| **Authentication & Roles** | Functional session auth | `django-allauth` + Django session cookies (`HttpOnly`) + custom `/api/csrf/` endpoint. Duplicate `auth_session` and `auth_login` definitions exist in `educonnect/users/api_views.py`. |
| **Admin Portal** | Partially implemented | Can create/list/toggle Universities and Agents and reset University passwords, but `AdminAgentSerializer` lacks `update()` (plaintext password risk on `PATCH`/`PUT`), `AdminUniversitySerializer` omits new University profile fields, and `admin_portal/tests.py` is empty. |
| **Agent Management** | Missing core domain | Agents exist only as `User(role="AGENT")` records. There is **no `AgentProfile`**, **no `AgentUniversityRelationship`**, and **no agent-level ownership/isolation** on `Student`, `Application`, or `Document`. |
| **Student Management** | Functional CRUD, weak isolation | Rich models (`Student`, `StudentIdentity`, `EnglishTest`, `EducationRecord`, `WorkExperience`), but **Agent A can view/edit/delete Agent B's students**, and `StudentSerializer.user` is writable by students on `PATCH`. |
| **University Module** | Profile & Dept/Course CRUD solid; Intake/Catalogue/CRM missing | University Profile was recently enhanced (`0002`), and Department/Course CRUD enforce strict university isolation. However, **Intakes**, **Tuition Fees**, **Eligibility**, **Catalogue Publishing**, **University Student-Snapshot Access**, and **External CRM Integration** are missing. Also `educonnect/templates/universities/login.html` is broken (contains Department Management HTML). |
| **Application Module** | Basic workflow works; university review & state machine incomplete | University isolation is enforced on `/api/applications/`. Missing `CourseIntake` link, status-transition state machine, agent ownership isolation, pagination/filtering, and initial creation history entry. |
| **Document Module** | Protected storage & download implemented | Uses `ProtectedDocumentStorage` outside `MEDIA_ROOT` and enforces university attachment scoping. Missing document versioning, MIME/magic-byte validation (extension-only), agent isolation, and `review_comments` reset on file replacement. |
| **Frontend (React)** | Functional SPA with legacy unused folders | Uses Axios + Vite proxy + session auth. Contains unused legacy modules (`modules/applications/`, `modules/documents/`, `pages/Login.jsx`, `pages/UnavailablePage.jsx`) and **0 automated frontend tests**. |
| **Automated Tests** | Backend passing; zero frontend/admin tests | `pytest` passes **81/81** backend tests; `npm run lint` passes with **0 errors** (15 warnings); `npm run build` succeeds. Significant test gaps exist in `admin_portal`, agent isolation, and cross-university document isolation. |

---

## 2. Phase 1 – Complete Project Structure & Architecture Overview

### 2.1 Directory & Application Inventory

#### Backend Django Applications (`config/settings/base.py` -> `LOCAL_APPS`)

1. **`educonnect.users`** (`educonnect/users/`): Custom email-based `User` model with `Role` choices, signup/login/session/logout API views, allauth adapters, and legacy user views.
2. **`educonnect.admin_portal`** (`educonnect/admin_portal/`): Admin dashboard summary API and `AdminUniversityViewSet` / `AdminAgentViewSet` (no models of its own).
3. **`educonnect.students`** (`educonnect/students/`): `Student`, `StudentIdentity`, `EnglishTest`, `EducationRecord`, `WorkExperience` models and DRF ViewSets.
4. **`educonnect.universities`** (`educonnect/universities/`): `University` and `UniversityCampusImage` models, file validators, profile DRF API, duplicate admin university create API (`admin_views.py`), and legacy Django template views (`views.py`).
5. **`educonnect.departments`** (`educonnect/departments/`): `Department` model, DRF APIs (`api_views.py`), and legacy Django template views (`views.py`).
6. **`educonnect.courses`** (`educonnect/courses/`): `Course` model, DRF APIs (`views.py`), and a hybrid Django template + `fetch()` page (`page_views.py`).
7. **`educonnect.documents`** (`educonnect/documents/`): `Document` model, `ProtectedDocumentStorage`, upload/download/attach/verification APIs.
8. **`educonnect.applications`** (`educonnect/applications/`): `Application` and `ApplicationStatusHistory` models, status update API, and basic university/course catalog APIs (`CatalogUniversityListAPIView`, `CatalogCourseListAPIView`).
9. **`educonnect.contrib.sites`** (`educonnect/contrib/sites/`): Cookiecutter site migrations.

#### Leftover / Placeholder Root Directories

- `D:\EDUCONNECT\applications\`: Contains **only** stale `__pycache__` `.pyc` artifacts (`0001_initial`, `admin`, `models`, `serializers`, `urls`, `views`) from before the app was placed inside `educonnect/applications/`. No `.py` source files exist here.
- `D:\EDUCONNECT\edu-crm\`: Contains only `README.md` (`# edu-crm\nCRM`).

#### React Frontend Structure (`frontend/src/`)

- **Entry & Routing**: `main.jsx`, `App.jsx` (defines `HomePage`, `ProtectedLayout`, `RoleRoute`, `WorkspaceRoutes`).
- **Context**: `context/authContext.js`, `context/AuthProvider.jsx`, `context/useAuth.js`.
- **Services**: `services/api.js` (Axios wrapper + CSRF fetcher), `authService.js`, `adminService.js`, `studentService.js`, `applicationService.js`, `documentService.js`, `universityService.js`.
- **Shared Components**: `components/AppShell.jsx`, `components/Feedback.jsx`, `components/StatusBadge.jsx`, `components/UniversityProfileSection.jsx`.
- **Active Pages**: `LoginPage.jsx`, `SignupPage.jsx`, `DashboardPage.jsx`, `StudentsPage.jsx`, `StudentFormPage.jsx`, `StudentProfilePage.jsx`, `ApplicationsPage.jsx`, `ApplicationDetailPage.jsx`, `ApplicationFormPage.jsx`, `DocumentsPage.jsx`, `UniversityPortalPage.jsx`, `UnsupportedRolePage.jsx`, plus `modules/admin/pages/AdminDashboard.jsx` & `modules/admin/components/AdminSidebar.jsx`.
- **Unused / Legacy Files**: `pages/Login.jsx`, `pages/UnavailablePage.jsx`, `modules/applications/*`, `modules/documents/*`.

### 2.2 Communication Architecture (React <-> Django <-> PostgreSQL)

1. **React -> Django**:
   - In development (`frontend/vite.config.js`), Vite proxies `/accounts`, `/api`, `/media`, `/static`, and `/users` to `VITE_DJANGO_ORIGIN` (default `http://127.0.0.1:8001`) with `changeOrigin: true`.
   - `frontend/src/services/api.js` uses `axios.request` with `withCredentials: true` against `/api/`.
   - Because `CSRF_COOKIE_HTTPONLY = True` in `config/settings/base.py`, JavaScript cannot read `csrftoken` from `document.cookie`. Before any non-idempotent request (`POST`, `PUT`, `PATCH`, `DELETE`), `apiRequest()` calls `GET /api/csrf/?_=<timestamp>` and sends the returned token in the `X-CSRFToken` header.
   - `App.jsx` resolves the user's role via `AuthProvider` -> `GET /api/auth/session/`.
2. **Django -> PostgreSQL**:
   - `config/settings/base.py` configures PostgreSQL (`django.db.backends.postgresql`, `ATOMIC_REQUESTS = True`) using `DATABASE_URL` or `POSTGRES_*` environment variables.
   - `docker-compose.local.yml` connects `educonnect-django-1` (port `8001:8000`) to `educonnect-postgres-1` (PostgreSQL 18, port `5432`) and `educonnect-mailpit-1` (`8025:8025`).
   - `docker-compose.production.yml` places `traefik` in front of `django` (Gunicorn on `5000`) and `nginx` (serving `/media/`), backed by `postgres` and `redis`.

### 2.3 Overall System Architecture Diagram

```mermaid
flowchart TD
    subgraph Client["Browser / React 19 SPA (Vite)"]
        UI["Pages & Modules (Admin, Agent, Student, University)"]
        API["services/api.js (Axios + CSRF + Session Cookie)"]
        UI --> API
    end

    subgraph Proxy["Dev: Vite Proxy | Prod: Traefik + Nginx"]
        RP["Reverse Proxy (/api, /accounts, /media, /users)"]
    end

    subgraph Backend["Django 6.0 + DRF Backend"]
        Auth["users (Session Auth + Allauth + /api/csrf/)"]
        AdminAPI["admin_portal (/api/admin/)"]
        UniAPI["universities, departments, courses"]
        AppAPI["applications (/api/applications/)"]
        StuAPI["students (/api/students/, /identities/, ...)"]
        DocAPI["documents (/api/documents/)"]
    end

    subgraph Storage["Data & File Storage"]
        PG[("PostgreSQL 18 (ATOMIC_REQUESTS=True)")]
        PubMedia["MEDIA_ROOT (University logos, brochures, campus images)"]
        PrivMedia["PROTECTED_MEDIA_ROOT (Student & Application Documents)"]
        Redis[("Redis (Prod Cache / Future Queue)")]
    end

    API -->|"HTTPS / Session Cookie + X-CSRFToken"| RP
    RP --> Auth
    RP --> AdminAPI
    RP --> UniAPI
    RP --> AppAPI
    RP --> StuAPI
    RP --> DocAPI

    Auth --> PG
    AdminAPI --> PG
    UniAPI --> PG
    AppAPI --> PG
    StuAPI --> PG
    DocAPI --> PG

    UniAPI --> PubMedia
    DocAPI --> PrivMedia
    Backend -.-> Redis
```

### 2.4 Duplicates, Broken Files, and Inconsistencies

| Finding | Location | Details |
|---|---|---|
| **Duplicate function definitions** | `educonnect/users/api_views.py` | `auth_session` (lines 32–48, 126–143) and `auth_login` (lines 51–76, 146–193) are defined twice; the second definitions silently shadow the first. |
| **Broken university login HTML template** | `educonnect/templates/universities/login.html` | Contains a copy of `departments/department_list.html` ("Department Management") instead of a login form, breaking `/university/login/` HTML rendering. |
| **Stale university dashboard HTML template** | `educonnect/templates/universities/dashboard.html` | Shows Courses as `"COMING SOON"` / disabled (lines 487–491, 612–626) despite `/university/courses/` existing. |
| **Dual UI stacks (Django templates vs React)** | `universities/`, `departments/`, `courses/` | Legacy template views (`views.py`, `page_views.py`) expose outdated field subsets (e.g., `UniversityProfileForm` has 12 old fields; `courses/course_list.html` lacks the 9 fields from `0002` and edit/toggle UI). |
| **Duplicate admin university creation** | `educonnect/universities/admin_views.py` vs `educonnect/admin_portal/views.py` | `POST /api/universities/` defaults `status=PENDING` with `user.is_active=True`, while `POST /api/admin/universities/` defaults `status=ACTIVE` and syncs `user.is_active`. Both omit new `0002` University fields. |
| **Duplicate permission classes** | `universities/permissions.py`, `admin_portal/permissions.py`, `courses/permissions.py` | `IsAdminUser` is duplicated in two apps; `IsActiveUniversityUser` is duplicated in two apps. |
| **Duplicate CSRF endpoint** | `config/urls.py` (`/api/csrf/`) vs `educonnect/documents/urls.py` (`/api/documents/csrf/`) | Same URL name `csrf-token`; the documents version lacks `@never_cache` and `Cache-Control: no-store`. |
| **Unused React modules & pages** | `frontend/src/modules/applications/`, `frontend/src/modules/documents/`, `pages/Login.jsx`, `pages/UnavailablePage.jsx` | Superseded by `pages/ApplicationsPage.jsx`, `pages/DocumentsPage.jsx`, and `pages/LoginPage.jsx`; `modules/documents/services/documentService.js` still uses `fetch` + `/api/documents/csrf/`. |
| **Non-standard PK & mixed naming** | `educonnect/courses/models.py`, `educonnect/applications/models.py` | `Course` uses `course_id` instead of `id` and `course_name`/`course_description`/`course_details`; `University` uses `name`/`description`; `Student` uses `email_address` while `University` uses `official_email`. |
| **Stale root directories** | `D:\EDUCONNECT\applications\`, `D:\EDUCONNECT\edu-crm\` | Leftover `__pycache__` `.pyc` files and an empty 2-line README. |

---

## 3. Phase 2 – Module-by-Module Investigation

Classification Legend: **COMPLETED** | **PARTIALLY COMPLETED** | **MISSING** | **NEEDS IMPROVEMENT**

### A. Authentication and User Management
*Files:* `educonnect/users/{models.py,managers.py,forms.py,adapters.py,api_views.py,views.py,urls.py,admin.py}`, `config/urls.py`, `config/settings/{base.py,local.py,production.py}`.

| Feature | Status | Evidence & Technical Notes |
|---|---|---|
| Email-based `User` model & `User.Role` | **COMPLETED** | `User(AbstractUser)` (`educonnect/users/models.py`) uses `email` as `USERNAME_FIELD` and `Role` (`AGENT`, `STUDENT`, `UNIVERSITY`, `ADMIN`). |
| Student signup & profile auto-creation | **COMPLETED** | `UserSignupForm` + `auth_signup` (`POST /api/auth/signup/`) forces `role=STUDENT` and creates linked `Student`. |
| Agent, University, Admin login | **PARTIALLY COMPLETED** | `auth_login` (`POST /api/auth/login/`) authenticates all roles and blocks non-`ACTIVE` `UNIVERSITY` users (`403`). However, `educonnect/users/api_views.py` has duplicate `auth_login`/`auth_session` definitions, and legacy `/university/login/` renders broken `login.html`. |
| Session & CSRF management | **COMPLETED** | `HttpOnly` session & CSRF cookies; `/api/csrf/` (`csrf_token`) + `GET /api/auth/session/` (`auth_session`). |
| Role-based permission checks | **NEEDS IMPROVEMENT** | Enforced per view via custom DRF permissions, but `REST_FRAMEWORK` is unconfigured in `settings` (`AllowAny` + `BasicAuthentication` remain DRF defaults), and `UserDetailView` (`/users/<pk>/`) lacks object-level ownership check. |
| Email verification & auth throttling | **MISSING** | `ACCOUNT_EMAIL_VERIFICATION = "none"`; no rate limiting/throttling on login or signup. |
| University account ownership | **COMPLETED** | `University.user` is `OneToOneField(..., on_delete=models.PROTECT, related_name="university_profile")`. |

### B. Admin Module
*Files:* `educonnect/admin_portal/{views.py,serializers.py,permissions.py,urls.py}`, `educonnect/universities/{admin_views.py,admin_serializers.py}`, `frontend/src/modules/admin/`.

| Feature | Status | Evidence & Technical Notes |
|---|---|---|
| Admin dashboard summary | **COMPLETED** | `GET /api/admin/summary/` (`AdminDashboardSummaryView`) returns counts for universities, agents, students, and applications; wired to `AdminDashboard.jsx`. |
| University account creation | **PARTIALLY COMPLETED** | Dual endpoints exist (`POST /api/admin/universities/` and `POST /api/universities/`). Both omit new `0002` University fields (`institution_type`, `established_year`, `admissions_*`, `accreditation_*`). `AdminUniversitySerializer` lacks `update()` for `user_*` fields. |
| Agent account creation & management | **NEEDS IMPROVEMENT** | `AdminAgentViewSet` (`/api/admin/agents/`) creates agents, but **does not override `update()`** — sending `password` in `PATCH`/`PUT` stores plaintext in `User.password`. |
| Activation, suspension & password reset | **PARTIALLY COMPLETED** | Universities have `POST /api/admin/universities/<pk>/set-status/` (syncs `user.is_active`) and `.../reset-password/`. Agents only have generic `is_active` toggle via `PATCH` and **no password reset endpoint/UI**. |
| Admin oversight of students/applications | **MISSING** | `AdminDashboard.jsx` only manages Universities and Agents; no Admin drill-down views for Students, Applications, or Documents. |

### C. Agent Module
*Files:* `educonnect/users/models.py` (`Role.AGENT`), `educonnect/admin_portal/views.py` (`AdminAgentViewSet`), `frontend/src/pages/DashboardPage.jsx`.

| Feature | Status | Evidence & Technical Notes |
|---|---|---|
| Agent account role & login | **COMPLETED** | `User.Role.AGENT` created by Admin, logs in via `/api/auth/login/`. |
| Agent profile (`AgentProfile` / agency info) | **MISSING** | No `AgentProfile` model, agency name, license/registration, commission/tier, or `/profile` page for agents. |
| Agent-level data isolation | **MISSING** | **Critical gap:** `Student`, `Application`, and `Document` have no `agent`/`created_by` FK. Every `AGENT` can read, edit, and delete all agents' records. |
| Agent-University partnership relationships | **MISSING** | No `AgentUniversityRelationship` model, partnership request/approval workflow, or commission/eligibility gating. |
| Agent access to university info | **PARTIALLY COMPLETED** | Agents can only query minimal active lists via `GET /api/applications/catalog/universities/` and `courses/`, with no university detail view, brochure/logo access, or search/filter UI. |

### D. Student / Applicant Module
*Files:* `educonnect/students/{models.py,serializers.py,views.py,permissions.py,urls.py,admin.py}`, `frontend/src/pages/{StudentsPage.jsx,StudentFormPage.jsx,StudentProfilePage.jsx}`.

| Feature | Status | Evidence & Technical Notes |
|---|---|---|
| Student creation & profile CRUD | **COMPLETED** | `StudentViewSet` (`/api/students/`, `/api/students/my-profile/`) + React `StudentsPage`, `StudentFormPage`, `StudentProfilePage`. |
| Academic, English, Identity & Work records | **COMPLETED** | `EducationRecord`, `EnglishTest`, `StudentIdentity`, `WorkExperience` models + ViewSets (`/api/identities/`, `/api/english-tests/`, `/api/education/`, `/api/work-experience/`). |
| Student self-service editing | **PARTIALLY COMPLETED** | Backend allows `STUDENT` `PUT`/`PATCH` on own `Student` record, but **blocks** student editing of education/tests/identities/work (`IsAgentOrReadOnlyStudent`), and React hides the Edit button for students. |
| Student ownership & security | **NEEDS IMPROVEMENT** | `StudentSerializer` uses `fields = "__all__"` without `user` in `read_only_fields`, allowing a student to overwrite `Student.user` via `PATCH`. Also no agent ownership FK. |
| Data validation & duplicate detection | **MISSING** | Zero custom validation on dates, scores, primary identity uniqueness, or duplicate students (e.g., matching passport/email + DOB). |

### E. University Module *(Detailed in Phase 3 & Report 2)*
*Files:* `educonnect/universities/*`, `educonnect/departments/*`, `educonnect/courses/*`, `frontend/src/pages/UniversityPortalPage.jsx`, `frontend/src/components/UniversityProfileSection.jsx`.

| Feature | Status | Evidence & Technical Notes |
|---|---|---|
| University profile management | **COMPLETED** (API & React) / **NEEDS IMPROVEMENT** (Legacy HTML) | `GET/PUT/PATCH /api/universities/profile/` and `UniversityProfileSection.jsx` support all 5 sections, logos, brochures, accreditation docs, campus gallery, validation, and completion %. Legacy `UniversityProfileForm` (`forms.py`) is outdated. |
| University authentication & dashboard | **PARTIALLY COMPLETED** | React `/university/dashboard` works; legacy `/university/login/` HTML is broken (`login.html` has department HTML). |
| Department management | **COMPLETED** | `Department` model + `/api/departments/` (`list-create`, `detail`, `status`) + React UI + strict university isolation. |
| Course management | **PARTIALLY COMPLETED** | `Course` model + `/api/courses/` + React UI work with 16 fields, but **missing tuition fees, currency, eligibility, required documents, timestamps, and INACTIVE-department guard**; legacy `course_list.html` is outdated. |
| Intake management | **MISSING** | No `Intake` / `CourseIntake` model; `Course` has only single `application_start_date`/`end_date`. |
| University catalogue publishing | **MISSING** | No publishing controls or rich agent-facing university/course search & detail endpoints. |
| External CRM integration | **MISSING** | No integration config, course sync, push/pull dispatch, webhooks, or sync logs. |

### F. Application Module
*Files:* `educonnect/applications/{models.py,serializers.py,views.py,permissions.py,urls.py,admin.py}`, `frontend/src/pages/{ApplicationsPage.jsx,ApplicationFormPage.jsx,ApplicationDetailPage.jsx}`.

| Feature | Status | Evidence & Technical Notes |
|---|---|---|
| Application creation & associations | **PARTIALLY COMPLETED** | `Application` links `student`, `university`, `course` with auto `application_number`, duplicate `(student, course, intake)` check, and active university/course checks. Missing structured `Intake` link, active-department check, seat/deadline check, and `read_only_fields` on `application_number`. |
| Application status & history | **PARTIALLY COMPLETED** | `ApplicationStatusUpdateAPIView` (`PATCH /api/applications/<pk>/status/`) logs `ApplicationStatusHistory` atomically. However, `POST /api/applications/` logs no initial history, and **no state-machine rules** prevent invalid jumps (e.g., `draft -> accepted`). |
| University application retrieval & review | **PARTIALLY COMPLETED** | Universities can list/view own applications and set `under_review`, `more_info`, `accepted`, `rejected`. However, universities **cannot view full student academic/English/identity profiles** (`/api/students/` returns 403 to `UNIVERSITY`) and cannot inspect document verification remarks on a dedicated review screen. |
| External submission reference | **PARTIALLY COMPLETED** | `Application` has `submission_method`, `submission_date`, `external_reference` fields, but no automated external CRM dispatch or `ExternalApplicationReference` table. |

### G. Document Module
*Files:* `educonnect/documents/{models.py,serializers.py,views.py,permissions.py,urls.py,admin.py}`, `frontend/src/pages/DocumentsPage.jsx`.

| Feature | Status | Evidence & Technical Notes |
|---|---|---|
| Document upload, storage & categorisation | **COMPLETED** | `Document` supports 8 categories, stores files in `PROTECTED_MEDIA_ROOT` via `ProtectedDocumentStorage`, validates `.pdf/.jpg/.jpeg/.png` and 10 MB max. |
| Student & application relationships | **COMPLETED** | Nullable FKs to `Student` and `Application` with `POST /api/documents/<pk>/attach/` consistency validation. |
| Document verification | **PARTIALLY COMPLETED** | `PATCH /api/documents/<pk>/verification/` records `verification_status`, `verified_by`, `verification_date`, `review_comments`. File replacement in `DocumentSerializer.update()` resets status/verifier but **leaves stale `review_comments`**. React `DocumentsPage.jsx` lacks Reject/Remarks UI. |
| Document version management | **MISSING** | Replacing `document_file` overwrites and **deletes** the previous file; no `DocumentVersion` history exists. |
| File access security | **NEEDS IMPROVEMENT** | `DocumentDownloadAPIView` streams via `FileResponse` scoped by `get_documents_for_user()`. Enforces university isolation (`application__university__user=user`), but lacks agent isolation and uses extension-only validation (no MIME/magic-byte check). |

---

## 4. Phase 5 – Database Architecture Investigation

### 4.1 Existing Tables Inventory (Verified via `python manage.py showmigrations` & `models.py`)

| App | Model / Table | Key Columns & Relationships | Existing Constraints / Indexes |
|---|---|---|---|
| `users` | `User` (`users_user`) | `id`, `email` (unique), `password`, `name`, `role` (`AGENT`/`STUDENT`/`UNIVERSITY`/`ADMIN`), `is_active`, `is_staff`, `is_superuser`, `last_login`, `date_joined` | Unique index on `email` |
| `students` | `Student` (`students_student`) | `id`, `user_id` (`OneToOne` -> `User`, `SET_NULL`), 27 personal/contact/citizenship/visa/english fields, `created_at`, `updated_at` | Unique index on `user_id` |
| `students` | `StudentIdentity` | `id`, `student_id` (`FK` -> `Student`, `CASCADE`), `document_type`, `document_number`, `is_primary_identity_document`, `verification_status`, dates | FK index on `student_id` |
| `students` | `EnglishTest` | `id`, `student_id` (`FK` -> `Student`, `CASCADE`), `english_test_type`, `test_date`, 5 score `DecimalField`s | FK index on `student_id` |
| `students` | `EducationRecord` | `id`, `student_id` (`FK` -> `Student`, `CASCADE`), `education_level`, institution/qualification/dates/grades | FK index on `student_id` |
| `students` | `WorkExperience` | `id`, `student_id` (`FK` -> `Student`, `CASCADE`), employer, job_title, dates, `currently_employed` | FK index on `student_id` |
| `universities` | `University` (`universities_university`) | `id`, `user_id` (`OneToOne` -> `User`, `PROTECT`), `name`, `logo`, `institution_type`, `established_year`, `official_email`, `admissions_*`, `phone_number`, `website`, `description`, address fields, `registration_number`, `accreditation_*`, `brochure`, `status`, timestamps | Unique index on `user_id` |
| `universities` | `UniversityCampusImage` | `id`, `university_id` (`FK` -> `University`, `CASCADE`), `image`, `caption`, `uploaded_at` | FK index on `university_id` |
| `departments` | `Department` | `id`, `university_id` (`FK` -> `University`, `CASCADE`), `name`, `code`, `description`, `status`, timestamps | `UniqueConstraint(university, name)`, `UniqueConstraint(university, code)` |
| `courses` | `Course` | `course_id` (PK), `department_id` (`FK` -> `Department`, `CASCADE`), `course_code`, `course_name`, `qualification_level`, `degree_type`, `course_duration`, `duration_unit`, `study_mode`, `delivery_mode`, `medium_of_instruction`, `course_description`, `course_details`, `seat_available`, `application_start_date`, `application_end_date`, `status` | `CheckConstraint(seat_available >= 0)`, `CheckConstraint(end >= start)`, `CheckConstraint(duration > 0)`, partial `UniqueConstraint(department, course_code)` |
| `applications` | `Application` | `id`, `student_id` (`FK`, `CASCADE`, nullable), `university_id` (`FK`, `PROTECT`, nullable), `course_id` (`FK`, `PROTECT`, nullable), `application_number` (unique), `intake` (`CharField`), `application_status`, `submission_method`, `submission_date`, `external_reference`, `notes`, timestamps | `UniqueConstraint(student, course, intake)` |
| `applications` | `ApplicationStatusHistory` | `id`, `application_id` (`FK` -> `Application`, `CASCADE`), `previous_status`, `new_status`, `changed_by_id` (`FK` -> `User`, `SET_NULL`), `remarks`, `changed_at` | FK indexes |
| `documents` | `Document` | `id`, `student_id` (`FK`, `CASCADE`, nullable), `application_id` (`FK`, `SET_NULL`, nullable), `document_category`, `document_name`, `document_file`, `original_filename`, `uploaded_at`, `file_size`, `expiry_date`, `verification_status`, `verified_by_id` (`FK`, `SET_NULL`), `verification_date`, `review_comments`, timestamps | FK indexes |

### 4.2 Entity Comparison & Gap Analysis

| Required Entity | Existing Equivalent | Gap Classification |
|---|---|---|
| `User` | `educonnect.users.models.User` | Exists; minor admin fieldset gap. |
| `AgentProfile` | None | **Missing table** (agency metadata, license, primary contact, verification status). |
| `Lead` | None | **Missing table** (optional pre-applicant inquiry/lead pipeline before converting to `Student`). |
| `Applicant` | `educonnect.students.models.Student` | Exists (`Student`); **missing `agent` (`created_by`/`assigned_agent`) FK**. |
| `AcademicQualification` | `educonnect.students.models.EducationRecord` | Exists (`EducationRecord`); do not duplicate. |
| `University` | `educonnect.universities.models.University` | Exists (`University` + `UniversityCampusImage`). |
| `AgentUniversityRelationship` | None | **Missing table** (partnership status, commission/contract metadata, catalogue access permissions). |
| `Department` | `educonnect.departments.models.Department` | Exists; DB unique constraints are case-sensitive while validation is case-insensitive. |
| `Course` | `educonnect.courses.models.Course` | Exists; **missing tuition fees, currency, eligibility, required documents, `is_published`, external ID, timestamps**; has redundant `course_details` + `course_description`. |
| `Intake` | None (free-text `Application.intake` + single dates on `Course`) | **Missing table** (`CourseIntake`). |
| `Document` | `educonnect.documents.models.Document` | Exists; **missing `uploaded_by` FK** for agent isolation. |
| `DocumentVersion` | None | **Missing table** (previous file versions are deleted on update). |
| `Application` | `educonnect.applications.models.Application` | Exists; **missing `submitted_by_agent` FK and `course_intake` FK**; FKs are currently `null=True` at DB level. |
| `ApplicationStatusHistory` | `educonnect.applications.models.ApplicationStatusHistory` | Exists; missing `source` (`PORTAL` vs `EXTERNAL_CRM` vs `WEBHOOK`) and index on `(application, changed_at)`. |
| `UniversityIntegration` | None | **Missing table** (CRM mode, base URL, encrypted auth credentials, webhook secret, mapping config). |
| `IntegrationSyncLog` | None | **Missing table** (audit trail for course syncs, application dispatches, status webhooks, retries). |
| `ExternalApplicationReference` | Partial (`Application.external_reference`) | **Missing table** (or normalized extension for per-system IDs, sync state, payload snapshot, retry count). |

### 4.3 Missing Constraints, Indexes & Migration Risks

1. **Missing Database Indexes**: High-frequency filter/lookup columns lack explicit `db_index=True` / `Meta.indexes`:
   - `University.status`, `University.country`, `Course.status`, `Department.status`
   - `Application.application_status`, `Application.external_reference`, `(Application.university_id, Application.application_status)`, `(Application.student_id, Application.created_at)`
   - `Document.verification_status`, `Document.document_category`
   - `ApplicationStatusHistory(application_id, changed_at)`
2. **Case-Sensitive vs Case-Insensitive Constraints**: `Department(university, name)`, `Department(university, code)`, `Course(department, course_code)`, and `Application(student, course, intake)` use exact DB `UniqueConstraint`s while serializers check `iexact` — concurrent requests differing only in case could bypass Python validation unless functional `Lower(...)` unique constraints are used.
3. **Nullable FKs on `Application`**: `student`, `university`, `course` are `null=True, blank=True` in DB (`0002_application_relationships.py`). If any FK is null, `UniqueConstraint(student, course, intake)` does not prevent duplicates in PostgreSQL (unless `NULLS NOT DISTINCT` or non-null FKs are enforced).
4. **Migration Risks**:
   - Adding `AgentProfile` / `created_by` or `submitted_by_agent` FKs to existing `Student`, `Application`, `Document` rows **must** start nullable (`null=True, blank=True`) or include a data migration backfilling legacy rows.
   - Replacing `Application.intake` (`CharField`) with `CourseIntake` FK requires a multi-step migration: keep `intake` text temporarily (or backfill `CourseIntake` rows per `(course, intake)`) before making `course_intake` primary.
   - Making `Course.application_start_date` / `application_end_date` optional (once moved to `CourseIntake`) must preserve or drop `course_application_dates_valid` `CheckConstraint` safely.

### 4.4 Recommended Database Entity Relationship Diagram

```mermaid
erDiagram
    USER ||--o| AGENT_PROFILE : "has (AGENT)"
    USER ||--o| STUDENT : "owns (STUDENT)"
    USER ||--o| UNIVERSITY : "owns (UNIVERSITY)"

    AGENT_PROFILE ||--o{ STUDENT : "manages"
    AGENT_PROFILE ||--o{ AGENT_UNIVERSITY_RELATIONSHIP : "partners"
    UNIVERSITY ||--o{ AGENT_UNIVERSITY_RELATIONSHIP : "approves"

    STUDENT ||--o{ STUDENT_IDENTITY : "has"
    STUDENT ||--o{ ENGLISH_TEST : "has"
    STUDENT ||--o{ EDUCATION_RECORD : "has"
    STUDENT ||--o{ WORK_EXPERIENCE : "has"

    UNIVERSITY ||--o{ UNIVERSITY_CAMPUS_IMAGE : "displays"
    UNIVERSITY ||--o{ DEPARTMENT : "contains"
    DEPARTMENT ||--o{ COURSE : "offers"
    COURSE ||--o{ COURSE_INTAKE : "schedules"

    STUDENT ||--o{ APPLICATION : "submits"
    AGENT_PROFILE ||--o{ APPLICATION : "submits_for"
    UNIVERSITY ||--o{ APPLICATION : "receives"
    COURSE ||--o{ APPLICATION : "targets"
    COURSE_INTAKE ||--o{ APPLICATION : "for_intake"

    APPLICATION ||--o{ APPLICATION_STATUS_HISTORY : "tracks"
    APPLICATION ||--o| EXTERNAL_APPLICATION_REFERENCE : "maps_to"

    STUDENT ||--o{ DOCUMENT : "owns"
    APPLICATION ||--o{ DOCUMENT : "attaches"
    DOCUMENT ||--o{ DOCUMENT_VERSION : "versions"

    UNIVERSITY ||--o| UNIVERSITY_INTEGRATION : "configures"
    UNIVERSITY_INTEGRATION ||--o{ INTEGRATION_SYNC_LOG : "logs"
```

---

## 5. Phase 6 – API Investigation

### 5.1 Complete Existing API Inventory

| Module | Existing Endpoint | HTTP Method | Current Status | Recommended Changes |
|---|---|---|---|---|
| **Auth / Config** | `/api/csrf/` | `GET` | **Completed** | Keep as canonical CSRF endpoint. |
| **Auth / Users** | `/api/auth/session/` | `GET` | **Needs Improvement** | Remove duplicate definition in `users/api_views.py`. |
| **Auth / Users** | `/api/auth/login/` | `POST` | **Needs Improvement** | Remove duplicate definition; add DRF/rate-limit throttling. |
| **Auth / Users** | `/api/auth/signup/` | `POST` | **Needs Improvement** | Add throttling and optional email verification setting support. |
| **Auth / Users** | `/api/auth/logout/` | `POST` | **Completed** | Keep. |
| **Admin Portal** | `/api/admin/summary/` | `GET` | **Completed** | Add pending partnership/sync counts in later phases. |
| **Admin Portal** | `/api/admin/universities/` | `GET`, `POST` | **Needs Improvement** | Expose new `0002` University fields; retire duplicate `POST /api/universities/`. |
| **Admin Portal** | `/api/admin/universities/{id}/` | `GET`, `PUT`, `PATCH`, `DELETE` | **Needs Improvement** | Handle `user_*` updates cleanly or mark write-only on create only; clean up orphaned `User` on delete. |
| **Admin Portal** | `/api/admin/universities/{id}/set-status/` | `POST` | **Completed** | Keep; add audit log entry. |
| **Admin Portal** | `/api/admin/universities/{id}/reset-password/` | `POST` | **Completed** | Keep. |
| **Admin Portal** | `/api/admin/agents/` | `GET`, `POST` | **Completed** | Link to `AgentProfile` when created. |
| **Admin Portal** | `/api/admin/agents/{id}/` | `GET`, `PUT`, `PATCH`, `DELETE` | **Needs Improvement (Critical)** | Override `AdminAgentSerializer.update()` to hash password via `set_password()` and run `validate_password()`. |
| **Universities** | `/api/universities/` | `POST` | **Needs Improvement (Duplicate)** | Deprecate/unify with `/api/admin/universities/` to prevent divergent `status`/`is_active` behavior. |
| **Universities** | `/api/universities/profile/` | `GET`, `PUT`, `PATCH` | **Completed** | Keep; add `is_published`/integration status read-only flags later. |
| **Departments** | `/api/departments/` | `GET`, `POST` | **Completed** | Add pagination & `?status=`/`?search=` filtering. |
| **Departments** | `/api/departments/{id}/` | `GET`, `PUT`, `PATCH` | **Completed** | Keep. |
| **Departments** | `/api/departments/{id}/status/` | `PATCH` | **Completed** | Warn or cascade handling for active courses when deactivating. |
| **Courses** | `/api/courses/` | `GET`, `POST` | **Needs Improvement** | Add fees, currency, eligibility, required docs; restrict `department_id` to `ACTIVE` departments; add pagination/search. |
| **Courses** | `/api/courses/{course_id}/` | `GET`, `PUT`, `PATCH` | **Needs Improvement** | Same field & `INACTIVE` department guard additions. |
| **Courses** | `/api/courses/{course_id}/toggle-status/` | `PATCH` | **Completed** | Keep; consider explicit status endpoint matching departments. |
| **Students** | `/api/students/` | `GET`, `POST` | **Needs Improvement** | Scope `AGENT` queryset by `agent`/`AgentProfile`; add pagination & search. |
| **Students** | `/api/students/my-profile/` | `GET` | **Needs Improvement** | Allow `PUT`/`PATCH` for student self-service (excluding read-only `user`). |
| **Students** | `/api/students/{id}/` | `GET`, `PUT`, `PATCH`, `DELETE` | **Needs Improvement (Security)** | Add `user` to `StudentSerializer.read_only_fields`; enforce agent ownership. |
| **Students** | `/api/identities/`, `/api/english-tests/`, `/api/education/`, `/api/work-experience/` | `GET`, `POST`, `PUT`, `PATCH`, `DELETE` | **Needs Improvement** | Add date/score validation, agent scoping, and optional student self-editing. |
| **Applications** | `/api/applications/` | `GET`, `POST` | **Needs Improvement** | Add `agent` scoping, `application_number` in `read_only_fields`, `course_intake` FK, initial status history log, pagination/filters. |
| **Applications** | `/api/applications/{id}/` | `GET`, `PUT`, `PATCH` | **Needs Improvement** | Enforce status transition rules, agent ownership, and allow university read-only applicant snapshot. |
| **Applications** | `/api/applications/{id}/status/` | `PATCH` | **Needs Improvement** | Enforce valid state-machine transitions and trigger external CRM/webhook sync if applicable. |
| **Applications** | `/api/applications/{id}/history/` | `GET` | **Completed** | Include `source` (`PORTAL`/`EXTERNAL_CRM`) when integration is added. |
| **Applications** | `/api/applications/catalog/universities/` | `GET` | **Needs Improvement** | Expand with logo, institution type, country, accreditation, partnership filtering, pagination. |
| **Applications** | `/api/applications/catalog/courses/` | `GET` | **Needs Improvement** | Fix 500 error on non-integer `?university=`; add fees, eligibility, intakes, rich fields, search/filter. |
| **Documents** | `/api/documents/csrf/` | `GET` | **Needs Improvement (Duplicate)** | Remove duplicate; standardize on `/api/csrf/`. |
| **Documents** | `/api/documents/` | `GET`, `POST` | **Needs Improvement** | Fix 500 on non-integer `?student=`/`?application=`; enforce agent scoping; omit broken `document_file` raw URL or map cleanly. |
| **Documents** | `/api/documents/{id}/` | `GET`, `PUT`, `PATCH`, `DELETE` | **Needs Improvement** | Clear `review_comments` on file replacement; preserve `DocumentVersion` history; enforce agent scoping. |
| **Documents** | `/api/documents/{id}/download/` | `GET` | **Completed** | Enforce agent scoping alongside existing university/student scoping. |
| **Documents** | `/api/documents/{id}/attach/` | `POST` | **Needs Improvement** | Enforce agent ownership of both document and application. |
| **Documents** | `/api/documents/{id}/verification/` | `PATCH` | **Needs Improvement** | Allow universities to review/flag application-attached documents (or request re-upload) + agent scoping. |

### 5.2 Missing Endpoints Required for Full EDUCONNECT Architecture

- **Intakes**: `GET/POST /api/courses/{course_id}/intakes/`, `GET/PUT/PATCH /api/intakes/{id}/`, `PATCH /api/intakes/{id}/status/`
- **Agent-University Catalogue & Partnerships**:
  - `GET /api/catalog/universities/` & `GET /api/catalog/universities/{id}/` (including logo, campus images, brochure, departments)
  - `GET /api/catalog/courses/` & `GET /api/catalog/courses/{course_id}/` (fees, eligibility, intakes, deadlines)
  - `GET/POST /api/partnerships/`, `PATCH /api/partnerships/{id}/approve/`, `PATCH /api/partnerships/{id}/suspend/`
- **University Application Review**:
  - `GET /api/universities/applications/` (or enhanced `/api/applications/` returning embedded student academic/English/identity summary + attached documents for the owning university)
  - `POST /api/applications/{id}/request-documents/`
- **External CRM Integration & Sync**:
  - `GET/PUT/PATCH /api/universities/integration/` (connector config, test connection)
  - `POST /api/universities/integration/sync-courses/` & `GET /api/universities/integration/logs/`
  - `POST /api/applications/{id}/submit/` (triggers validation + internal/external submission + `ExternalApplicationReference` creation)
  - `GET /api/integrations/v1/applications/` (for pull-mode university CRMs using API Key / OAuth2)
  - `POST /api/integrations/webhooks/status/` & `POST /api/integrations/webhooks/courses/` (HMAC-signed inbound webhooks from university CRMs)

---

## 6. Phase 7 – Security Investigation

### 6.1 Isolation Verification

- **University A vs University B Isolation**: **VERIFIED & ENFORCED** across all university-owned endpoints:
  - `UniversityProfileAPIView` filters `user=request.user, status=ACTIVE`; `remove_campus_image_ids` is filtered against `updated_instance.campus_images`.
  - `Department` and `Course` APIs scope querysets to `university__user=request.user` + `ACTIVE`.
  - `Application` APIs scope `UNIVERSITY` users via `_accessible_applications(user)` to `university__user=user, university__status=ACTIVE`.
  - `Document` APIs scope `UNIVERSITY` users via `get_documents_for_user(user)` to `application__university__user=user, application__university__status=ACTIVE`.
  - `/api/students/*` completely blocks `UNIVERSITY` users (`403`).
- **Agent A vs Agent B Isolation**: **NOT ISOLATED (CRITICAL GAP)**.
  - Neither `Student`, `Application`, nor `Document` stores an `agent` / `created_by` FK. Any `AGENT` user can view, modify, attach, verify, and delete any other `AGENT`'s students, applications, and documents.

### 6.2 Security Findings Summary

| Severity | Finding | Location | Remediation |
|---|---|---|---|
| **CRITICAL** | **Plaintext password storage on Agent update** | `educonnect/admin_portal/serializers.py` (`AdminAgentSerializer`) | Override `update()` to pop `password`, run `validate_password()`, and call `instance.set_password(...)`. |
| **CRITICAL** | **No Agent-to-Agent tenant isolation** | `educonnect/students/`, `applications/`, `documents/` | Add `agent`/`created_by` FK (`PROTECT`/`SET_NULL`) and scope `AGENT` querysets and object permissions per agent/agency. |
| **HIGH** | **Student can overwrite `Student.user` via `PATCH`** | `educonnect/students/serializers.py` (`StudentSerializer` uses `fields = "__all__"`) | Explicitly add `"user"` to `read_only_fields` (and remove `"user"` from student-editable fields). |
| **HIGH** | **No application status transition state machine** | `educonnect/applications/views.py`, `serializers.py` | Enforce role- and state-based transition validation (e.g., disallow `draft -> accepted` or `rejected -> accepted`). |
| **HIGH** | **Production Traefik/Nginx/CSRF misconfigurations** | `compose/production/{traefik/traefik.yml,nginx/default.conf}`, `config/settings/production.py` | Replace hardcoded `Host('localhost')` and `server_name localhost`, fix Traefik `hostsProxyHeaders: ['X-CSRFToken']`, configure `CSRF_TRUSTED_ORIGINS` in `production.py`, increase `SECURE_HSTS_SECONDS`, run `migrate` in prod entrypoint/start. |
| **MEDIUM** | **No DRF global `REST_FRAMEWORK` config (`BasicAuthentication` active)** | `config/settings/base.py` | Set `DEFAULT_AUTHENTICATION_CLASSES = ["rest_framework.authentication.SessionAuthentication"]` and `DEFAULT_PERMISSION_CLASSES = ["rest_framework.permissions.IsAuthenticated"]`. |
| **MEDIUM** | **Extension-only validation on `Document.document_file`** | `educonnect/documents/models.py` | Add PDF magic-byte (`%PDF-`) and Pillow image verification (matching `educonnect/universities/validators.py`). |
| **MEDIUM** | **Auth brute-force / unverified signup exposure** | `educonnect/users/api_views.py`, `config/settings/base.py` | Add rate limiting/throttling on `auth_login`/`auth_signup` and enable email verification for public student signups. |
| **MEDIUM** | **Client-writable `application_number` & `UserDetailView` missing owner check** | `applications/serializers.py`, `users/views.py` | Add `application_number` to `read_only_fields`; restrict `UserDetailView` to `request.user` (or admin). |
| **LOW** | **Stale `review_comments` on document replace & orphan files on cascade delete** | `documents/serializers.py`, `documents/models.py`, `universities/models.py` | Clear `review_comments` when replacing a file; use post-delete signals/transaction hooks for storage cleanup. |

---

## 7. Phase 8 – Testing & Code Quality

### 7.1 Executed Checks & Test Results (Read-Only)

- **`python manage.py check`**: `System check identified no issues (0 silenced).`
- **`python manage.py showmigrations`**: All migrations across all apps applied (`[X]`).
- **`pytest -v` (Full Backend Suite)**: **81 passed** (`49 warnings` for missing `/app/staticfiles/` in test env, `4 subtests passed` in `11.10s`):
  - `config/tests.py`: 1 passed
  - `educonnect/applications/tests.py`: 10 passed
  - `educonnect/courses/tests.py`: 6 passed
  - `educonnect/departments/tests.py`: 4 passed
  - `educonnect/documents/tests.py`: 11 passed
  - `educonnect/students/tests.py`: 9 passed
  - `educonnect/universities/tests.py`: 8 passed
  - `educonnect/users/tests/`: 26 passed
  - `tests/test_merge_production_dotenvs_in_dotenv.py`: 6 passed
- **`ruff check --ignore EXE002 educonnect config`**: **280 lint/style issues** in pre-existing files (including two `F811` redefinitions in `users/api_views.py`, missing single-line imports, long lines, `TRY003`/`EM101`/`PT009`).
- **`npm --prefix frontend run lint` (`oxlint`)**: **0 errors**, 15 pre-existing warnings (`react(set-state-in-effect)`, `react(purity)`, unused `Circle`, `react(only-export-components)`).
- **`npm --prefix frontend run build` (`vite build`)**: **Succeeded** (`✓ built in 1.44s`).
- **Frontend Automated Tests**: **0 tests exist** (no Vitest/Jest/Playwright configured in `frontend/package.json`).

### 7.2 Recommended Additional Test Coverage

1. **`admin_portal` tests (currently 0 tests)**: University & agent CRUD, status sync, password reset, and `PATCH /api/admin/agents/{id}/` password hashing verification.
2. **Cross-agent isolation tests**: Verify Agent A receives 403/404 for Agent B's students, applications, and documents once ownership FKs are added.
3. **Cross-university document isolation tests**: Explicitly test University A vs University B on `/api/documents/{id}/` and `/download/` (currently only 1 university exists in `documents/tests.py`).
4. **Auth edge cases**: `auth_login` rejecting `PENDING`/`SUSPENDED` universities, `is_superuser` -> `ADMIN` mapping, and `Student` `PATCH` rejection if trying to alter `user`.
5. **Intake, Catalogue, & CRM Integration tests**: Multi-intake CRUD/capacity, catalogue visibility & partnership gating, course sync idempotency/failure logs, application dispatch & external reference persistence, HMAC webhook signature verification, and status state-machine rejections.
6. **Frontend tests**: Add Vitest + React Testing Library for role routing, `UniversityProfileSection` validation/file previews, `ApplicationFormPage`, and Playwright E2E smoke tests.
