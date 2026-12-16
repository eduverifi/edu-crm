import { BrowserRouter, Link, Navigate, Outlet, Route, Routes } from 'react-router-dom'

import AdminDashboard from './modules/admin/pages/AdminDashboard'
import AgencyTeamPage from './pages/AgencyTeamPage'
import AppShell from './components/AppShell'
import { AuthProvider } from './context/AuthProvider'
import { useAuth } from './context/useAuth'
import ApplicationDetailPage from './pages/ApplicationDetailPage'
import ApplicationFormPage from './pages/ApplicationFormPage'
import ApplicationsPage from './pages/ApplicationsPage'
import DashboardPage from './pages/DashboardPage'
import DocumentsPage from './pages/DocumentsPage'
import LoginPage from './pages/LoginPage'
import SignupPage from './pages/SignupPage'
import StudentFormPage from './pages/StudentFormPage'
import StudentProfilePage from './pages/StudentProfilePage'
import StudentsPage from './pages/StudentsPage'
import UniversityPortalPage from './pages/UniversityPortalPage'
import UnsupportedRolePage from './pages/UnsupportedRolePage'
import ApplicationReviewPage from './pages/ApplicationReviewPage'
import './App.css'
import './HomePage.css'

export function getRoleHome(role) {
  if (role === 'ADMIN') return '/admin/dashboard'
  if (role === 'UNIVERSITY') return '/university/dashboard'
  return '/dashboard'
}

function HomePage() {
  return (
    <div className="website">

      {/* Navigation */}
      <header className="navbar">
        <Link to="/" className="brand">
          <span className="brand-icon">E</span>
          EDUCONNECT
        </Link>

        <nav className="nav-links">
          <a href="#home">Home</a>
          <a href="#about">About</a>
          <a href="#contact">Contact</a>
        </nav>

        <div style={{ display: 'flex', gap: '12px', alignItems: 'center' }}>
          <Link to="/signup" className="secondary-button">
            Sign Up
          </Link>
          <Link to="/login" className="nav-login">
            Sign In
          </Link>
        </div>
      </header>

      {/* Hero Section */}
      <section className="hero-section" id="home">
        <div className="hero-content">

          <span className="hero-label">
            YOUR UNIVERSITY APPLICATION PARTNER
          </span>

          <h1>
            Your Future Starts
            <span> With EDUCONNECT.</span>
          </h1>

          <p>
            Discover universities, explore courses, submit applications
            and track your admission journey through one simple platform.
          </p>

          <div className="hero-buttons">
            <Link to="/signup" className="primary-button">
              Student Sign Up →
            </Link>

            <Link to="/login" className="secondary-button">
              Sign In
            </Link>
          </div>

          <div className="hero-note">
            <span>✓</span> One platform for students, agencies, universities and admins
          </div>

        </div>

        <div className="hero-visual">
          <div className="visual-card">
            <div className="visual-icon">🎓</div>
            <h3>Start Your Journey</h3>
            <p>Connect with universities and take your next step.</p>

            <div className="visual-line"></div>

            <div className="visual-bottom">
              <span>EDUCONNECT</span>
              <span>Explore • Apply • Track</span>
            </div>
          </div>
        </div>
      </section>

      {/* About Section */}
      <section className="about-section" id="about">
        <div className="section-heading">
          <span className="section-label">ABOUT EDUCONNECT</span>
          <h2>Everything in One Place</h2>
          <p>
            A central platform connecting students, agencies, universities and
            administrators to simplify the admission process.
          </p>
        </div>

        <div className="feature-grid">

          <div className="feature-card">
            <div className="feature-icon">🌍</div>
            <h3>Explore Universities</h3>
            <p>
              Discover universities and available academic opportunities.
            </p>
          </div>

          <div className="feature-card">
            <div className="feature-icon">📝</div>
            <h3>Easy Applications</h3>
            <p>
              Submit applications and manage your admission information.
            </p>
          </div>

          <div className="feature-card">
            <div className="feature-icon">📊</div>
            <h3>Track Progress</h3>
            <p>
              Follow your application status and receive updates.
            </p>
          </div>

        </div>
      </section>

      {/* Footer */}
      <footer className="footer" id="contact">
        <div className="footer-brand">
          <span className="brand-icon">E</span>
          EDUCONNECT
        </div>

        <p>
          Connecting students, agencies and universities through a simpler
          admission journey.
        </p>

        <span className="copyright">
          © 2026 EDUCONNECT. All rights reserved.
        </span>
      </footer>

    </div>
  )
}

function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <WorkspaceRoutes />
      </AuthProvider>
    </BrowserRouter>
  )
}

function ProtectedLayout({ useShell = true }) {
  const { loading, role } = useAuth()

  if (loading) return <div className="app-loading">Connecting to EduConnect…</div>
  if (role === 'UNSUPPORTED') return <UnsupportedRolePage />
  if (!role) return <Navigate to="/login" replace />

  return useShell ? <AppShell /> : <Outlet />
}

function RoleRoute({ roles }) {
  const { role } = useAuth()
  return roles.includes(role) ? <Outlet /> : <Navigate to={getRoleHome(role)} replace />
}

function AgencyOwnerRoute() {
  const { role, user } = useAuth()
  if (role !== 'AGENT' || user?.agency_role !== 'OWNER') {
    return <Navigate to={getRoleHome(role)} replace />
  }
  return <Outlet />
}

function WorkspaceRoutes() {
  return (
    <Routes>
      <Route path="/" element={<HomePage />} />
      <Route path="/welcome" element={<Navigate to="/" replace />} />
      <Route path="/login" element={<LoginPage />} />
      <Route path="/signup" element={<SignupPage />} />

      {/* Admin uses its own sidebar layout */}
      <Route element={<ProtectedLayout useShell={false} />}>
        <Route element={<RoleRoute roles={['ADMIN']} />}>
          <Route path="/admin/dashboard" element={<AdminDashboard section="overview" />} />
          <Route path="/admin/universities" element={<AdminDashboard section="universities" />} />
          <Route path="/admin/agencies" element={<AdminDashboard section="agencies" />} />
          <Route path="/admin/agents" element={<Navigate to="/admin/agencies" replace />} />
        </Route>
      </Route>

      {/* Student, Agent (Agency), University share AppShell */}
      <Route element={<ProtectedLayout />}>
        <Route element={<RoleRoute roles={['AGENT', 'STUDENT']} />}>
          <Route path="/dashboard" element={<DashboardPage />} />
        </Route>

        <Route element={<RoleRoute roles={['AGENT']} />}>
          <Route path="/applications/new" element={<ApplicationFormPage />} />
          <Route path="/applications/:id/edit" element={<ApplicationFormPage />} />
          <Route path="/applications/:id/review" element={<ApplicationReviewPage />} />
        </Route>

        <Route element={<RoleRoute roles={['STUDENT']} />}>
          <Route path="/profile" element={<StudentProfilePage />} />
          <Route path="/profile/edit" element={<StudentFormPage />} />
        </Route>

        <Route element={<RoleRoute roles={['AGENT', 'STUDENT', 'UNIVERSITY']} />}>
          <Route path="/applications" element={<ApplicationsPage />} />
          <Route path="/applications/:id" element={<ApplicationDetailPage />} />
          <Route path="/documents" element={<DocumentsPage />} />
        </Route>

        <Route element={<RoleRoute roles={['AGENT', 'UNIVERSITY']} />}>
          <Route path="/students/:id" element={<StudentProfilePage />} />
        </Route>

        <Route element={<RoleRoute roles={['AGENT']} />}>
          <Route path="/students" element={<StudentsPage />} />
          <Route path="/students/:id/edit" element={<StudentFormPage />} />
          <Route element={<AgencyOwnerRoute />}>
            <Route path="/agency/team" element={<AgencyTeamPage />} />
          </Route>
        </Route>

        <Route element={<RoleRoute roles={['UNIVERSITY']} />}>
          <Route path="/university/dashboard" element={<UniversityPortalPage section="overview" />} />
          <Route path="/university/profile" element={<UniversityPortalPage section="profile" />} />
          <Route path="/university/departments" element={<UniversityPortalPage section="departments" />} />
          <Route path="/university/courses" element={<UniversityPortalPage section="courses" />} />
        </Route>
      </Route>

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}

export default App
