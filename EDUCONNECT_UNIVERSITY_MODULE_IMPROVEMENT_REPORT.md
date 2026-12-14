# EDUCONNECT – University Module Audit & External CRM Integration Improvement Report

**Report Date:** 2026-12-14  
**Project Root:** `D:\EDUCONNECT`  
**Focus:** Deep-dive audit of the University Module (`universities`, `departments`, `courses`, plus `applications` catalog/review touchpoints) and architectural blueprint for External University CRM Integration.

---

## 1. Executive Summary

The existing EDUCONNECT University Module has a solid foundation for **University Profile Management**, **Department Management**, and **core Course CRUD** with strong university-level tenant isolation (`IsActiveUniversityUser`). However, to operate as a scalable B2B/B2C Education CRM connecting education agents with heterogeneous university CRMs (Django, Spring Boot, Laravel, or portal-only universities), the module requires targeted enhancements in **five key areas**:

1. **Academic & Commercial Completeness**: Adding **Tuition Fees, Currency, Eligibility, Language Requirements, Required Documents**, and a dedicated **`CourseIntake` (Intake) model** so courses can run multiple intakes (e.g., January 2027, May 2027, September 2027).
2. **Agent Catalogue & Partnership Gating**: Replacing the minimal `CatalogUniversityListAPIView` / `CatalogCourseListAPIView` (`applications/views.py`) with a searchable, filterable Catalogue API gated by **`AgentUniversityRelationship`** approvals.
3. **University Application Review Portal**: Enabling CRM-less universities to inspect full applicant academic/English/identity profiles (currently blocked by `/api/students/` 403), request missing/updated documents, and run a strict status state machine.
4. **External CRM Integration Engine**: Introducing a connector/adapter layer (`UniversityIntegration`, `IntegrationSyncLog`, `ExternalApplicationReference`) supporting **Course Sync**, **Hybrid Push/Pull Application Dispatch**, and **HMAC-signed Status Webhooks**.
5. **Cleanup of Legacy & Divergent Code**: Fixing broken `templates/universities/login.html`, unifying duplicate admin university creation (`universities/admin_views.py` vs `admin_portal/views.py`), and resolving `CourseSerializer` / `Department` deactivation edge cases.

---

## 2. Phase 3 – Detailed University Module Audit

### A. University Profile (`educonnect/universities/`)

*Inspected Files:* `models.py`, `serializers.py`, `api_views.py`, `api_urls.py`, `validators.py`, `forms.py`, `views.py`, `admin.py`, `admin_serializers.py`, `admin_views.py`, `templates/universities/{login.html,dashboard.html,profile.html}`, `frontend/src/components/UniversityProfileSection.jsx`, `frontend/src/pages/UniversityPortalPage.jsx`.

| Requirement | Existing Implementation | Status | Gaps & Recommendations |
|---|---|---|---|
| University Name | `University.name` (`CharField(255)`) | **Completed** | Add optional `short_name` / `tagline` for catalog cards. |
| University Logo | `University.logo` (`ImageField`, JPG/PNG <= 5 MB, PIL-verified) | **Completed** | Addressed in `0002` migration + `UniversityProfileSection.jsx` preview. |
| Official Website & Description | `University.website` (`URLField`), `description` (`TextField`) | **Completed** | Present in model, serializer, and React UI. |
| Country, Location & Address | `country`, `state`, `city`, `address_line_1`, `address_line_2`, `postal_code` | **Completed** | Add DB index on `country` and optional `timezone` / `campus_type` for intake deadline clarity. |
| Contact & Admissions Contact | `official_email`, `phone_number`, `admissions_email`, `admissions_contact_person`, `admissions_contact_number` | **Completed** | Login email (`User.email`) stays isolated from `official_email` & `admissions_email`. |
| Registration & Accreditation | `registration_number`, `institution_type`, `established_year`, `accreditation_body`, `accreditation_grade`, `accreditation_reference_number`, `accreditation_certificate` | **Completed** | Certificate supports PDF/JPG/PNG (<= 10 MB) with magic-byte/PIL verification. |
| Media (Brochure & Campus Images) | `University.brochure` (PDF <= 10 MB) + `UniversityCampusImage` (up to 12 images) | **Completed** | Cascade/admin deletes do not automatically delete files from storage (recommend post-delete cleanup signal). |
| University Active/Inactive Status | `University.status` (`PENDING`, `ACTIVE`, `SUSPENDED`) — read-only on `/api/universities/profile/` | **Completed** | Add separate `is_published_in_catalog` boolean so an `ACTIVE` university can finish onboarding before appearing to agents. |
| Legacy HTML & Admin Sync | `UniversityProfileForm` (`forms.py`), `AdminUniversitySerializer` (`admin_portal`), `AdminCreateUniversitySerializer` (`universities`) | **Needs Improvement** | `UniversityProfileForm` still only has 12 legacy fields; `templates/universities/login.html` contains `department_list.html` instead of a login form; `AdminUniversitySerializer` omits all `0002` fields; `POST /api/universities/` duplicates `POST /api/admin/universities/` with divergent `status`/`is_active` defaults. |

### B. Department Management (`educonnect/departments/`)

*Inspected Files:* `models.py`, `serializers.py`, `api_views.py`, `api_urls.py`, `forms.py`, `views.py`, `urls.py`, `admin.py`, `tests.py`, `frontend/src/pages/UniversityPortalPage.jsx`.

- **Implemented**:
  - `Department` model (`university` FK `CASCADE`, `name`, `code`, `description`, `status` = `ACTIVE`/`INACTIVE`, timestamps).
  - DRF endpoints: `GET/POST /api/departments/`, `GET/PUT/PATCH /api/departments/<id>/`, `PATCH /api/departments/<id>/status/`.
  - Strict tenant scoping (`university__user=request.user, university__status=ACTIVE`) and `university` set server-side in `perform_create`.
  - Case-insensitive duplicate validation per university for `name` and `code` in `DepartmentSerializer`.
- **Gaps & Recommendations**:
  1. **Case-sensitive DB constraint**: `UniqueConstraint(fields=["university", "name"])` and `("university", "code")` in `models.py` are case-sensitive, whereas Python checks `iexact`. Replace with functional `Lower("name")` / `Lower("code")` unique constraints.
  2. **Deactivating a department with active courses**: `DepartmentStatusAPIView` allows setting `status=INACTIVE` without warning or handling active courses (though `CatalogCourseListAPIView` excludes courses under `INACTIVE` departments).
  3. **Missing `departments/permissions.py`**: `departments/api_views.py` imports `IsActiveUniversityUser` from `educonnect.universities.permissions` (which is fine, or move shared university permissions to `educonnect/universities/permissions.py` consistently).
  4. **Missing search/pagination** on `/api/departments/`.

### C. Course Management (`educonnect/courses/`)

*Inspected Files:* `models.py`, `serializers.py`, `views.py`, `urls.py`, `page_views.py`, `page_urls.py`, `permissions.py`, `admin.py`, `tests.py`, `templates/courses/course_list.html`, `frontend/src/pages/UniversityPortalPage.jsx`.

| Required Course Capability | Existing Implementation | Status | Gap Analysis |
|---|---|---|---|
| Course name & code | `course_name` (`CharField(150)`), `course_code` (`CharField(30)`) | **Completed** | Partial `UniqueConstraint(department, course_code)` when non-blank; should use `Lower("course_code")` at DB level. |
| Department link | `department` (`ForeignKey(Department, CASCADE)`) | **Needs Improvement** | `CourseSerializer` restricts `department_id` to the university's departments, **but does not exclude `INACTIVE` departments**. |
| Degree level & type | `qualification_level` (`Certificate`, `Diploma`, `Undergraduate`, `Postgraduate`, `Doctoral`, `Other`), `degree_type` | **Completed** | Present in model, API, and React UI. |
| Description & Duration | `course_description`, `course_details` (legacy), `course_duration`, `duration_unit` (`Months`, `Years`), `study_mode`, `delivery_mode`, `medium_of_instruction` | **Partially Completed** | `course_details` duplicates `course_description` (consolidate/deprecate `course_details`); missing `created_at` / `updated_at` timestamps on `Course`. |
| **Tuition fees & currency** | **None** | **Missing** | Must add `tuition_fee` (`DecimalField`), `currency` (ISO-4217 e.g. `USD`, `GBP`, `AUD`, `EUR`, `INR`), `fee_period` (`PER_YEAR`, `TOTAL_PROGRAM`, `PER_SEMESTER`), `application_fee`, `scholarship_available`. |
| **Eligibility requirements** | **None** | **Missing** | Must add `min_academic_score` / `eligibility_summary` (`TextField`), `prerequisite_qualification` (`CharField`), `min_age` / `work_experience_years`. |
| **Language requirements** | Only `medium_of_instruction` | **Missing** | Must add structured `english_requirements` (e.g., `min_ielts_overall`, `min_ielts_band`, `min_toefl`, `min_pte`, or JSON/child table for test thresholds). |
| **Required documents** | **None** | **Missing** | Must add `required_document_categories` (referencing `Document.DocumentCategory` choices / JSON list or M2M template) so agents know which documents are mandatory before submitting. |
| **Intakes & deadlines** | Single `application_start_date`, `application_end_date`, `seat_available` | **Partially Completed** | Cannot represent multiple intakes per course. |
| Course status & admin | `status` (`ACTIVE`/`INACTIVE`) + `/toggle-status/` | **Partially Completed** | `courses/admin.py` is empty (not registered in Django Admin); `templates/courses/course_list.html` lacks the 9 `0002` fields, edit modal, and status toggle. |

### D. Intake Management

*Current State:* **MISSING.**  
`Course` currently hardcodes a single pair of `application_start_date` and `application_end_date` (`DateField`, required) and a single `seat_available` integer. Meanwhile, `Application.intake` (`educonnect/applications/models.py`) is an unvalidated `CharField(max_length=100)` with a hardcoded `<datalist>` in `frontend/src/pages/ApplicationFormPage.jsx` (`September 2026`, `January 2027`, `May 2027`, `September 2027`).

**Why the current design cannot support multiple intakes:**
- A single `Course` row cannot simultaneously advertise **January 2027**, **May 2027**, and **September 2027** with independent opening/closing dates, seat quotas, fee revisions, or intake statuses (`OPEN` vs `CLOSED` vs `FULL`).
- `ApplicationSerializer.validate()` cannot verify whether the selected intake actually exists for that course, is currently open for applications, or still has seats.

**Recommended `CourseIntake` Model (`educonnect/courses/models.py`):**
- `id`: `BigAutoField` PK
- `course`: `ForeignKey(Course, on_delete=models.CASCADE, related_name="intakes")`
- `intake_name`: `CharField(100)` (e.g., `"January 2027"`, `"September 2027"`)
- `intake_code`: `CharField(50, blank=True)` (supports external CRM mapping, e.g., `"2027-01"`)
- `start_date`: `DateField(null=True, blank=True)` (program/term start date)
- `opening_date`: `DateField()` (application window opens)
- `closing_date`: `DateField()` (application deadline)
- `tuition_fee_override`: `DecimalField(max_digits=12, decimal_places=2, null=True, blank=True)` (optional per-intake fee override, falling back to `Course.tuition_fee`)
- `currency`: `CharField(3, blank=True)` (defaults to `Course.currency`)
- `total_seats`: `PositiveIntegerField(null=True, blank=True)`
- `seats_available`: `PositiveIntegerField(null=True, blank=True)`
- `status`: `TextChoices` (`UPCOMING`, `OPEN`, `CLOSED`, `FULL`, `CANCELLED`)
- `external_intake_id`: `CharField(120, blank=True, db_index=True)`
- **Constraints**: `UniqueConstraint(fields=["course", "intake_name"])`, `CheckConstraint(closing_date >= opening_date)`.
- **Application Link**: Add `course_intake = ForeignKey(CourseIntake, on_delete=PROTECT, null=True, blank=True)` to `Application` while keeping `intake` string populated/synced for backward compatibility during migration.

### E. University Catalogue Publishing

*Current State:* **PARTIALLY COMPLETED (Minimal Lookup Only).**
- `GET /api/applications/catalog/universities/` (`CatalogUniversityListAPIView` in `applications/views.py`) returns only `id`, `name`, `country`, `city` for any authenticated user.
- `GET /api/applications/catalog/courses/` (`CatalogCourseListAPIView`) returns only `course_id`, `course_name`, `department_id`, `department_name`, `university_id`, `university_name`, `seat_available`, `application_start_date`, `application_end_date`.
- **What is missing:**
  1. Agents cannot browse a dedicated Catalogue page, search by keyword/country/qualification level/study mode/fee range, or view university logos, brochures, campus photos, accreditation details, course descriptions, eligibility, tuition fees, or intake deadlines.
  2. There is no publishing workflow (`is_published` on `University` and `Course` + `published_at`) — every `ACTIVE` university/course appears immediately.
  3. **No authorization gating**: `CatalogUniversityListAPIView` and `CatalogCourseListAPIView` use `[IsAuthenticated]` only. There is no `AgentUniversityRelationship` model restricting partner-only universities/courses to approved agents.

**Recommended Catalogue Publishing Mechanism:**
1. Add `catalog_visibility` (`PUBLIC_TO_VERIFIED_AGENTS`, `PARTNER_AGENTS_ONLY`, `HIDDEN`) + `is_published` flags on `University` and `Course`.
2. Add `AgentUniversityRelationship` (`agent`, `university`, `status` = `PENDING`/`APPROVED`/`SUSPENDED`/`TERMINATED`, `commission_rate`, `contract_ref`, `approved_at`).
3. Provide paginated, filterable endpoints `/api/catalog/universities/`, `/api/catalog/universities/<id>/`, `/api/catalog/courses/`, `/api/catalog/courses/<course_id>/` that enforce visibility rules (`APPROVED` partnership required when `PARTNER_AGENTS_ONLY`).

---

## 3. Phase 4 – External University CRM Integration Architecture

EDUCONNECT must integrate seamlessly with universities running diverse tech stacks (University A: Django CRM, University B: Java Spring Boot, University C: PHP Laravel, University D: no CRM -> uses EDUCONNECT University Portal).

### A. University CRM Integration (`educonnect/integrations/`)

To avoid coupling EDUCONNECT to any university's internal schema, adopt a **Canonical EDUCONNECT Contract + Pluggable Adapter Pattern**:

1. **`UniversityIntegration` Model (1-to-1 with `University`)**:
   - `integration_mode`: `PORTAL_ONLY` (University D), `REST_PUSH_WEBHOOK` (University pushes/receives webhooks), `PULL_SYNC` (EDUCONNECT polls university CRM + pushes applications), `PARTNER_PULL_API` (External CRM polls EDUCONNECT).
   - `base_url`: `URLField(blank=True)`
   - `auth_type`: `NONE`, `API_KEY`, `BEARER_TOKEN`, `OAUTH2_CLIENT_CREDENTIALS`, `HMAC_SIGNED`
   - `encrypted_credentials`: Encrypted JSON blob (Fernet/KMS key from environment, never returned in API responses or logs).
   - `webhook_secret_encrypted`: Shared HMAC-SHA256 secret for inbound & outbound webhook signatures (`X-EduConnect-Signature` + `X-EduConnect-Timestamp` replay guard).
   - `external_university_id`: University's own identifier in its CRM.
   - `field_mapping_config`: `JSONField` (optional JSONPath/field-alias mapping for universities whose REST APIs use custom field names, backed by adapter classes).
   - `sync_enabled`, `sync_interval_minutes`, `last_sync_at`, `last_sync_status`.

2. **Connector Adapter Interface (`BaseUniversityConnector`)**:
   - `fetch_courses(since=None) -> list[CanonicalCourseDTO]`
   - `submit_application(canonical_payload) -> ExternalSubmissionResult`
   - `fetch_application_status(external_ref) -> CanonicalStatusDTO`
   - Implementations: `PortalOnlyConnector` (no-op, routes to built-in portal), `StandardRestConnector` (EDUCONNECT canonical JSON schema), and custom adapters/field-mappers per university CRM (Django/Spring Boot/Laravel REST endpoints).

3. **Communication Architecture Diagram**:

```mermaid
flowchart LR
    Agent["Education Agent (React SPA)"] --> Core["EDUCONNECT Core API & Portal"]

    subgraph IntegrationEngine["EDUCONNECT Integration & Sync Layer"]
        Router["Connector Router"]
        Queue["Async Task Queue + Redis"]
        Mapper["Canonical Schema Mapper & Validator"]
        Logs[("IntegrationSyncLog")]
        Router --> Mapper
        Queue --> Router
        Router --> Logs
    end

    Core --> IntegrationEngine

    Router -->|"REST + OAuth2/API Key"| UniA["University A (Django CRM)"]
    Router -->|"REST + Bearer + Webhook"| UniB["University B (Spring Boot CRM)"]
    Router -->|"Partner Pull API + HMAC Webhook"| UniC["University C (Laravel CRM)"]
    Core -->|"Direct Built-in UI & API"| UniD["University D (EDUCONNECT Portal Only)"]
```

### B. University Course Synchronisation

**Workflow:**
1. University adds/updates courses/intakes in its external CRM (Django/Spring Boot/Laravel).
2. **Trigger**: Either scheduled sync job (Celery/Redis beat every `sync_interval_minutes`) OR university CRM triggers `POST /api/integrations/webhooks/courses/` (or admin/university clicks "Sync Now").
3. **Fetch & Normalize**: Connector fetches courses updated since `last_sync_at` (or webhook payload), transforms via `field_mapping_config` into a canonical DTO (`external_course_id`, `department_code`, `course_code`, `course_name`, `qualification_level`, `tuition_fee`, `currency`, `eligibility`, `intakes[]`).
4. **Validate**: Run strict Django/DRF serializer validation (reject negative fees, invalid dates, missing required fields).
5. **Idempotent Upsert**: Match on `(university, external_course_id)` (and fallback `(department, course_code)`). Compute `sync_hash`; skip DB writes if unchanged. Update fees/seats/intakes atomically.
6. **Removed / Archived Courses**: If a full-catalog sync omits a previously synced `external_course_id`, **soft-deactivate** (`status = INACTIVE`, `is_published = False`) instead of deleting, preserving `Application` FK integrity (`on_delete=PROTECT`).
7. **Failure & Audit Handling**: Log every run in `IntegrationSyncLog` (records fetched, created, updated, deactivated, failed payload errors). Retry transient 5xx/network errors with exponential backoff and surface alerts in the University & Admin dashboards.

### C. Application Submission Workflow

1. Agent selects an approved `University`, `Course`, and open `CourseIntake`.
2. Agent selects (or creates) `Student` and attaches required `Document`s matching the course's `required_document_categories`.
3. Agent clicks **Submit Application** (`POST /api/applications/{id}/submit/`).
4. EDUCONNECT validates: intake is `OPEN`, seats > 0 (if tracked), required student profile fields & mandatory documents are attached, and current status allows transition to `submitted`.
5. EDUCONNECT transitions `Application.application_status = "submitted"`, sets `submission_date`, and logs `ApplicationStatusHistory`.
6. **Routing by `UniversityIntegration.integration_mode`**:
   - **`PORTAL_ONLY`**: Application immediately appears in the university's EDUCONNECT Portal queue.
   - **External CRM (`REST_PUSH_WEBHOOK` / `PULL_SYNC`)**: Asynchronous task dispatches canonical JSON payload + signed short-lived document download URLs (or multipart/base64 per connector config) with an `Idempotency-Key` header (`application_number`).
7. External CRM persists the application and returns `{"external_application_id": "...", "external_reference": "...", "status": "received"}`.
8. EDUCONNECT stores the response in `ExternalApplicationReference` (and mirrors `external_reference` on `Application`), logs `IntegrationSyncLog`, and makes the reference visible to the agent in `ApplicationDetailPage.jsx`.

```mermaid
sequenceDiagram
    autonumber
    actor Agent
    participant UI as EDUCONNECT React UI
    participant API as EDUCONNECT Backend
    participant DB as PostgreSQL
    participant Queue as Async Worker (Redis)
    participant CRM as External University CRM

    Agent->>UI: Select University, Course, Intake & Student + Docs
    Agent->>UI: Click Submit Application
    UI->>API: POST /api/applications/{id}/submit/
    API->>DB: Validate Intake, Docs, Transition -> save "submitted" + History
    API->>Queue: Enqueue dispatch_application(app_id)
    API-->>UI: 202/200 Submitted (Pending Sync)
    Queue->>CRM: POST /external/applications (Idempotency-Key + Auth + Payload)
    alt Dispatch Succeeded
        CRM-->>Queue: 201 Created {external_id, external_reference}
        Queue->>DB: Save ExternalApplicationReference + IntegrationSyncLog(SUCCESS)
    else Transient Error / Timeout
        CRM-->>Queue: 503 / Timeout
        Queue->>DB: Save IntegrationSyncLog(RETRYING) & schedule backoff retry
    end
    Agent->>UI: View Application Detail
    UI->>API: GET /api/applications/{id}/
    API-->>UI: Status + External Reference + Sync State
```

### D. University Application Retrieval: Push vs Pull Analysis

| Criterion | Push (EDUCONNECT -> University CRM) | Pull (University CRM -> EDUCONNECT) | Hybrid (Recommended) |
|---|---|---|---|
| **Latency** | Near real-time on submission | Delayed by university polling interval | Real-time push with pull catch-up |
| **University Firewall / Infra** | University must expose an HTTPS endpoint | Works behind university firewall (outbound HTTPS only) | Accommodates both firewall-locked and API-ready CRMs |
| **Reliability on Outage** | Requires EDUCONNECT retry queue & DLQ | University controls retry cursor when back online | Pull cursor recovers missed push deliveries |
| **Implementation Effort for University** | Must build inbound endpoint matching contract | Must schedule polling job | University picks Push, Pull, or Portal-Only |

**Recommendation:** Implement **Hybrid Push + Pull**:
- **Primary**: **Push** new submissions asynchronously via `REST_PUSH_WEBHOOK` (with `Idempotency-Key`, retries, and `IntegrationSyncLog`).
- **Secondary / Firewall-Friendly Option**: Provide a scoped, cursor-paginated **Partner Pull API** (`GET /api/integrations/v1/applications/?updated_since=...`) authenticated with per-university API credentials (`UniversityIntegration`) for universities like Laravel/legacy CRMs behind restrictive firewalls.
- **Portal-Only Fallback**: Universities with no CRM use the built-in EDUCONNECT University Portal directly.

### E. Application Status Synchronisation

Canonical EDUCONNECT status vocabulary: `draft`, `ready`, `submitted`, `received`, `under_review`, `more_info` (Documents Required), `conditional_offer`, `accepted`, `rejected`, `withdrawn`.

```mermaid
sequenceDiagram
    autonumber
    actor Reviewer as University Admissions Officer
    participant CRM as University CRM (Django/Spring/Laravel)
    participant Webhook as EDUCONNECT Webhook / Poll
    participant DB as PostgreSQL
    actor Agent as Education Agent

    Reviewer->>CRM: Update application decision (e.g., Conditional Offer / Docs Required)
    alt Webhook Mode (Preferred)
        CRM->>Webhook: POST /api/integrations/webhooks/status/ (HMAC-SHA256 Signature + Event ID)
        Webhook->>Webhook: Verify HMAC signature, timestamp & idempotency
    else Polling Fallback
        Webhook->>CRM: GET /external/applications/{external_id}/status
        CRM-->>Webhook: Current status + remarks
    end
    Webhook->>DB: Map external status -> canonical status
    Webhook->>DB: Validate state transition + update Application + ApplicationStatusHistory(source=EXTERNAL_CRM)
    Webhook-->>CRM: 200 OK {processed: true}
    Agent->>DB: Views updated status & remarks in Application Timeline
```

### F. EDUCONNECT University Portal (For Universities Without an Existing CRM)

To support **University D** natively inside EDUCONNECT without external software:
- **Profile, Departments, Courses**: Already present; extend Courses with fees/eligibility/required docs and add **Intakes** management tab in `UniversityPortalPage.jsx`.
- **University Applications Inbox**: Add a dedicated University Review view (or enhance `/applications/:id` for `UNIVERSITY` role) showing:
  - Incoming `submitted` / `under_review` / `more_info` applications scoped to `university__user=request.user`.
  - **Read-only Applicant Snapshot** embedded on `/api/applications/<id>/` (or `/api/universities/applications/<id>/`): personal details, `EducationRecord`s, `EnglishTest` scores, `StudentIdentity` metadata, and attached `Document`s with download links (never exposing `/api/students/` globally!).
  - **Document Request & Review Actions**: Allow university staff to request additional documents (`more_info` status + remarks), mark document review notes, and transition applications through `under_review -> accepted / rejected / more_info`.

---

## 4. Phase 9 – Recommended University Module Architecture

Preserve the Cookiecutter Django structure (`educonnect/<app>/`) and avoid unnecessary refactoring by organizing the 9 responsibilities cleanly:

| Responsibility | Target Django App | Key Components |
|---|---|---|
| 1. **University Profile Management** | `educonnect.universities` *(existing)* | `University`, `UniversityCampusImage`, `UniversityProfileAPIView`, `UniversityProfileSection.jsx` |
| 2. **Department Management** | `educonnect.departments` *(existing)* | `Department`, `/api/departments/*` |
| 3. **Course Management** | `educonnect.courses` *(existing)* | `Course` (extended with fees, currency, eligibility, required docs, `is_published`, `external_course_id`) |
| 4. **Intake Management** | `educonnect.courses` *(existing)* | New `CourseIntake` model + `/api/courses/<id>/intakes/` & `/api/intakes/<id>/` |
| 5. **University Catalogue Management** | `educonnect.universities` + `educonnect.courses` (or shared `catalog` views) | Replace minimal catalog views in `applications/views.py` with rich, paginated, partnership-aware `/api/catalog/universities/` & `/api/catalog/courses/` |
| 6. **Agent-University Partnership Management** | `educonnect.universities` (or `educonnect.partnerships` *(new)*) | `AgentProfile` (in `users` or `agents`), `AgentUniversityRelationship`, approval & catalogue access gating |
| 7. **University Application Management** | `educonnect.applications` *(existing)* | Application submission (`POST .../submit/`), state-machine validation, embedded student snapshot for owning university |
| 8. **External CRM Integration** | `educonnect.integrations` *(new)* | `UniversityIntegration`, `IntegrationSyncLog`, `ExternalApplicationReference`, `BaseUniversityConnector`, Celery/Redis tasks, course sync |
| 9. **Application Status Synchronisation** | `educonnect.integrations` + `educonnect.applications` | Signed inbound webhooks (`/api/integrations/webhooks/status/`), outbound dispatch, canonical status mapper, `ApplicationStatusHistory` |

---

## 5. Phase 10 – 9-Phase Development Roadmap

### PHASE 1 – Fix Existing Implementation Issues
- **Features**: Fix broken `templates/universities/login.html` and stale `templates/universities/dashboard.html`; remove duplicate `auth_session`/`auth_login` in `users/api_views.py`; fix `AdminAgentSerializer.update()` plaintext password bug; make `StudentSerializer.user` and `ApplicationSerializer.application_number` read-only; fix `500` errors on non-integer query params in `CatalogCourseListAPIView` & `DocumentListCreateAPIView`; remove unused React folders/duplicate CSRF endpoint; configure `REST_FRAMEWORK` in `base.py` and fix production Traefik/Nginx/CSRF settings.
- **Backend/DB/API Changes**: Serializer/view/template fixes; **no schema migrations**.
- **Frontend Changes**: Clean up unused `modules/applications/`, `modules/documents/`, `Login.jsx`, `UnavailablePage.jsx`.
- **Dependencies**: None.
- **Acceptance Criteria**: All security regressions resolved; `pytest`, `ruff`, `oxlint`, and `vite build` pass; `/university/login/` renders a real login form.
- **Priority**: **P0 (Critical)**

### PHASE 2 – Complete University Profile, Department & Course Management
- **Features**: Add `tuition_fee`, `currency`, `fee_period`, `application_fee`, `eligibility_requirements`, `english_requirements`, `required_document_categories`, `is_published`, and `created_at`/`updated_at` to `Course`; enforce `ACTIVE` department guard on course creation/editing; register `Course` in Django Admin; add case-insensitive `Lower(...)` DB constraints; sync `AdminUniversitySerializer` with `0002` University fields; retire duplicate `POST /api/universities/`.
- **Backend/DB/API Changes**: Migration on `courses` and `departments`; updated `CourseSerializer` & `AdminUniversitySerializer`.
- **Frontend Changes**: Update `UniversityPortalPage.jsx` Course form with fee/currency/eligibility/language/required-doc sections; sync or retire legacy `course_list.html` / `profile.html`.
- **Dependencies**: Phase 1.
- **Acceptance Criteria**: Universities can fully define course fees, eligibility, and required docs; courses cannot be assigned to `INACTIVE` departments.
- **Priority**: **P0 (High)**

### PHASE 3 – Add Intake Management
- **Features**: Introduce `CourseIntake` model supporting multiple intakes per course (Jan/May/Sep 2027, etc.) with independent opening/closing dates, seats, optional fee overrides, and status (`UPCOMING`, `OPEN`, `CLOSED`, `FULL`, `CANCELLED`). Link `Application.course_intake` FK and validate intake capacity/deadlines on submission.
- **Backend/DB/API Changes**: New `CourseIntake` table (`courses` migration); `Application.course_intake` nullable FK + data backfill (`applications` migration); `/api/courses/<id>/intakes/` and `/api/intakes/<id>/` endpoints.
- **Frontend Changes**: Intake management sub-panel inside `UniversityPortalPage.jsx` (Courses); dynamic Intake selector in `ApplicationFormPage.jsx` replacing hardcoded `<datalist>`.
- **Dependencies**: Phase 2.
- **Acceptance Criteria**: One course supports multiple intakes; agents can only submit to `OPEN` intakes within deadline and seat capacity.
- **Priority**: **P0 (High)**

### PHASE 4 – Implement Agent Profile, Isolation & University Catalogue Access
- **Features**: Introduce `AgentProfile`, `AgentUniversityRelationship` (partnership request/approval), and `agent` ownership FKs on `Student`, `Application`, and `Document` to enforce strict Agent A vs Agent B isolation. Build searchable, filterable, paginated University & Course Catalogue gated by `is_published` and approved partnerships.
- **Backend/DB/API Changes**: New tables + nullable ownership FKs with backfill migration; `GET /api/catalog/universities/`, `/api/catalog/universities/<id>/`, `/api/catalog/courses/`, `/api/catalog/courses/<id>/`, `/api/partnerships/*`.
- **Frontend Changes**: New Agent Catalogue & University Detail pages (displaying logo, campus gallery, brochure PDF, accreditation, courses, fees, intakes) + Partnership management UI for Universities & Agents.
- **Dependencies**: Phase 3.
- **Acceptance Criteria**: Agent A cannot access Agent B's records; agents only see published universities/courses they are authorized to represent.
- **Priority**: **P1 (High)**

### PHASE 5 – Implement University Application Receiving & Ownership
- **Features**: Add explicit `POST /api/applications/{id}/submit/` endpoint, application status state-machine transitions, initial `ApplicationStatusHistory` creation on `POST`, document attachment completeness validation against course `required_document_categories`, and `DocumentVersion` preservation.
- **Backend/DB/API Changes**: `DocumentVersion` model; `ApplicationStatusUpdate` state-machine validator; `submit` action.
- **Frontend Changes**: Guided submission readiness checklist in `ApplicationFormPage.jsx` / `ApplicationDetailPage.jsx`; document rejection & remarks UI in `DocumentsPage.jsx`.
- **Dependencies**: Phase 4.
- **Acceptance Criteria**: Invalid status jumps rejected with 400/403; incomplete applications cannot be submitted; previous document files are versioned, not lost.
- **Priority**: **P1 (High)**

### PHASE 6 – Implement University Portal Review Workflow
- **Features**: Complete portal experience for CRM-less universities (`PORTAL_ONLY`): dedicated University Applications inbox/dashboard metrics, read-only embedded Applicant Snapshot (`EducationRecord`, `EnglishTest`, `StudentIdentity`), document verification/request-reupload actions, and decision workflow (`under_review`, `more_info`, `conditional_offer`, `accepted`, `rejected`).
- **Backend/DB/API Changes**: Scoped `UniversityApplicationReviewSerializer` / `request-documents` action; strict `university__user=request.user` checks.
- **Frontend Changes**: Enhanced `UniversityPortalPage.jsx` (applications stats) and `ApplicationDetailPage.jsx` (rich applicant academic/English/document review panel for `UNIVERSITY` role).
- **Dependencies**: Phase 5.
- **Acceptance Criteria**: University staff can review complete applicant profiles and documents and issue decisions without touching `/api/students/` or seeing other universities' data.
- **Priority**: **P1 (High)**

### PHASE 7 – Implement External University CRM Integration
- **Features**: Build `educonnect/integrations/` with `UniversityIntegration`, `ExternalApplicationReference`, `IntegrationSyncLog`, `BaseUniversityConnector` adapters (Standard REST + configurable field-mapping + Partner Pull API), Celery/Redis async workers, and Course Sync pipeline (create/update/soft-deactivate).
- **Backend/DB/API Changes**: New `integrations` app & migrations; Celery worker container in `docker-compose.*.yml`; `/api/universities/integration/*` & `/api/integrations/v1/applications/` endpoints.
- **Frontend Changes**: University Integration Settings & Sync Logs tab in `UniversityPortalPage.jsx` + Admin integration monitor.
- **Dependencies**: Phase 5 & Phase 6.
- **Acceptance Criteria**: Course sync updates courses/intakes idempotently; submitted applications dispatch asynchronously to mock Django/Spring/Laravel endpoints and store `ExternalApplicationReference`.
- **Priority**: **P2 (Medium-High)**

### PHASE 8 – Implement Application Status Synchronisation
- **Features**: Add inbound HMAC-SHA256 signed webhook endpoints (`POST /api/integrations/webhooks/status/`, `.../courses/`) + polling fallback task for external CRMs to push status updates (`received`, `under_review`, `more_info`, `conditional_offer`, `accepted`, `rejected`, `withdrawn`) back into `Application` and `ApplicationStatusHistory`.
- **Backend/DB/API Changes**: `ApplicationStatusHistory.source` + `external_event_id` idempotency constraint; webhook verification middleware/service.
- **Frontend Changes**: Real-time sync badge & external timeline source indicator in `ApplicationDetailPage.jsx` (`StatusTimeline`).
- **Dependencies**: Phase 7.
- **Acceptance Criteria**: Duplicate webhooks are idempotent; tampered signatures/stale timestamps are rejected (`401`/`403`); status changes appear in agent & student timelines.
- **Priority**: **P2 (Medium-High)**

### PHASE 9 – Security Hardening, Testing & Production Readiness
- **Features**: Add DRF throttling/rate limiting, email verification enforcement, magic-byte validation on `Document`, automated Vitest + Playwright frontend/E2E tests, full isolation regression suite, and production Traefik/Nginx/HSTS/backup verification.
- **Backend/DB/API Changes**: Settings hardening (`REST_FRAMEWORK`, `CSRF_TRUSTED_ORIGINS`, throttling).
- **Frontend Changes**: Vitest unit/component tests + Playwright E2E suite.
- **Dependencies**: Phases 1–8.
- **Acceptance Criteria**: 0 critical/high security findings; >85% backend & frontend critical-path test coverage; production Docker stack passes smoke checks.
- **Priority**: **P0 (Ongoing / Gate before Prod)**
