# EduConnect frontend API integration

The Student Management workspace uses the Django REST API through Vite's
same-origin `/api/` proxy and Axios. Requests use the Django session cookie;
unsafe methods obtain a CSRF token from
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
| `POST /api/auth/login/` | Sign in with email and password | Allauth login validation; email verification is not required |
| `POST /api/auth/signup/` | Create and sign in to a Student account and linked profile | Public registration is restricted to Student; no verification email is sent |
| `POST /api/auth/logout/` | End the current Django session | Requires a valid CSRF token |
| `POST /api/students/`, `PATCH /api/students/{id}/` | Create and edit student profiles | Agent/Admin |
| `GET /api/identities/` | Identity-document metadata | Agent/Admin list all; Student sees their own records |
| `GET /api/english-tests/`, `/api/education/`, `/api/work-experience/` | Student profile history | Agent/Admin list all; Student sees their own records |
| `POST /api/identities/`, `PATCH`/`DELETE /api/identities/{id}/` | Create, edit, and remove identity-document metadata | Agent/Admin |
| `POST /api/english-tests/`, `PATCH`/`DELETE /api/english-tests/{id}/` | Create, edit, and remove English-test records | Agent/Admin |
| `POST /api/education/`, `PATCH`/`DELETE /api/education/{id}/` | Create, edit, and remove education records | Agent/Admin |
| `POST /api/work-experience/`, `PATCH`/`DELETE /api/work-experience/{id}/` | Create, edit, and remove work-experience records | Agent/Admin |

Email confirmation redirects to the frontend sign-in route. Local settings use
`http://127.0.0.1:5173/login`; set
`ACCOUNT_EMAIL_CONFIRMATION_ANONYMOUS_REDIRECT_URL` and
`ACCOUNT_EMAIL_CONFIRMATION_AUTHENTICATED_REDIRECT_URL` when deploying the
frontend on a different origin.

List responses may be either arrays or paginated objects with a `results` array;
the frontend normalizes both forms. Since the student APIs do not expose search,
filter, or pagination parameters, those student-list controls operate on the
authorized records returned by Django.

## Current backend gaps

- The identity endpoint serves record metadata, but there is no file upload,
  download, or attachment API. The frontend does not imply that a document file
  can be accessed.
- Agent dashboard and student-list totals are calculated from the returned
  student records; they are not server-side aggregate metrics.
- Public sign-up creates a Student account and a linked, initially minimal
  Student profile and signs the account in immediately. Students can complete
  the remaining profile details from their workspace.
- Agent and Admin accounts share the Student Management workspace.

The backend remains the authorization boundary. Frontend route guards only shape
the interface and do not replace API permission checks.
