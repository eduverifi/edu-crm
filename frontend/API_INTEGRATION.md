# EduConnect frontend API integration

The CRM uses the Django REST API through Vite's same-origin `/api/` proxy. Requests
use the Django session cookie; unsafe methods obtain a CSRF token from
`GET /api/csrf/` and send it in `X-CSRFToken`. Authentication uses Django
Allauth's login/signup forms and Django session cookies.

## Connected endpoints

| Endpoint | Frontend use | Access supported by the backend |
| --- | --- | --- |
| `GET /api/students/` | Agent student list | Agent/Admin list all; Student sees their own profile |
| `GET /api/students/{id}/` | Agent student profile | Agent/Admin list all; Student is scoped to their own profile |
| `GET /api/students/my-profile/` | Student profile details | Authenticated Student |
| `GET /api/csrf/` | Obtain a CSRF header token when the HttpOnly cookie cannot be read by JavaScript | Public token endpoint; token alone does not authenticate a request |
| `GET /api/auth/session/` | Load current user email, name, and exact role | Public response; authenticated sessions include the user |
| `POST /api/auth/login/` | Sign in with email and password | Allauth login validation; mandatory email verification is enforced |
| `POST /api/auth/signup/` | Create a Student account and linked profile | Public registration is restricted to Student; sends Allauth verification email |
| `POST /api/auth/logout/` | End the current Django session | Requires a valid CSRF token |
| `POST /api/students/`, `PATCH /api/students/{id}/` | Create and edit student profiles | Agent/Admin |
| `GET /api/identities/` | Identity-document metadata | Agent/Admin list all; Student sees their own records |
| `GET /api/english-tests/`, `/api/education/`, `/api/work-experience/` | Student profile history | Agent/Admin list all; Student sees their own records |
| `GET /api/applications/` | Application list and dashboard metrics | Agent/Admin list all; Student sees applications for their own profile |
| `POST /api/applications/` | Create an application | Agent/Admin |
| `GET /api/applications/{id}/history/` | Application status timeline | Agent/Admin; Student for their own application |
| `PATCH /api/applications/{id}/status/` | Change application status | Agent/Admin |

Email confirmation redirects to the frontend sign-in route. Local settings use
`http://127.0.0.1:5173/login`; set
`ACCOUNT_EMAIL_CONFIRMATION_ANONYMOUS_REDIRECT_URL` and
`ACCOUNT_EMAIL_CONFIRMATION_AUTHENTICATED_REDIRECT_URL` when deploying the
frontend on a different origin.

List responses may be either arrays or paginated objects with a `results` array;
the frontend normalizes both forms. Application records currently use student,
university, and course IDs because the API does not expose related university or
course records.

## Current backend gaps

- There are no university or course models/endpoints for selection, search, or
  detail pages. The frontend shows an explicit integration-required state instead
  of fabricated university data.
- The identity endpoint serves record metadata, but there is no file upload,
  download, or attachment API. The frontend does not imply that a document file
  can be accessed.
- Identity, English-test, education, and work records are displayed on student
  profiles, but the frontend does not yet include forms to create or edit those
  related records. Application management currently supports creation and status
  changes; the backend has no application detail-edit or delete endpoint.
- Public sign-up creates a Student account and a linked, initially minimal
  Student profile. Students complete the remaining profile details after
  verifying their email.
- Agent and Admin accounts share the staff workspace. University accounts are
  identified but their workspace is not available in this frontend.
- User-management APIs are not wired into the frontend.

The backend remains the authorization boundary. Frontend route guards only shape
the interface and do not replace API permission checks.
