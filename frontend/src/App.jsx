import { BrowserRouter, Navigate, Outlet, Route, Routes } from 'react-router-dom'

import AdminDashboard from './modules/admin/pages/AdminDashboard'
import AppShell from './components/AppShell'
import { AuthProvider } from './context/AuthProvider'
import { useAuth } from './context/useAuth'
import DashboardPage from './pages/DashboardPage'
import LoginPage from './pages/LoginPage'
import SignupPage from './pages/SignupPage'
import StudentFormPage from './pages/StudentFormPage'
import StudentProfilePage from './pages/StudentProfilePage'
import StudentsPage from './pages/StudentsPage'
import UnsupportedRolePage from './pages/UnsupportedRolePage'
import './App.css'
import './HomePage.css'

function HomePage() {
  return (
    <div className="website">

      {/* Navigation */}
      <header className="navbar">
        <a href="/welcome" className="brand">
          <span className="brand-icon">E</span>
          EDUCONNECT
        </a>

        <nav className="nav-links">
          <a href="#home">Home</a>
          <a href="#about">About</a>
          <a href="#contact">Contact</a>
        </nav>

        <a href="/login" className="nav-login">
          Login
        </a>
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
            <a href="/login" className="primary-button">
              Get Started →
            </a>

            <a href="#about" className="secondary-button">
              Learn More
            </a>
          </div>

          <div className="hero-note">
            <span>✓</span> One platform for students and universities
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
            A central platform connecting students, universities and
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
          Connecting students and universities through a simpler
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

function ProtectedLayout() {
  const { loading, role } = useAuth()

  if (loading) return <div className="app-loading">Connecting to EduConnect…</div>
  if (role === 'UNSUPPORTED') return <UnsupportedRolePage />
  if (!role) return <LoginPage />

  return <AppShell />
}

function RoleRoute({ roles }) {
  const { role } = useAuth()
  return roles.includes(role) ? <Outlet /> : <Navigate to="/dashboard" replace />
}

function WorkspaceRoutes() {
  return (
    <Routes>
      <Route path="/welcome" element={<HomePage />} />
      <Route path="/admin/dashboard" element={<AdminDashboard />} />
      <Route path="/login" element={<LoginPage />} />
      <Route path="/signup" element={<SignupPage />} />
      <Route path="/" element={<ProtectedLayout />}>
        <Route index element={<Navigate to="/dashboard" replace />} />
        <Route path="dashboard" element={<DashboardPage />} />
        <Route element={<RoleRoute roles={['AGENT']} />}>
          <Route path="students" element={<StudentsPage />} />
          <Route path="students/new" element={<StudentFormPage />} />
          <Route path="students/:id" element={<StudentProfilePage />} />
          <Route path="students/:id/edit" element={<StudentFormPage />} />
        </Route>
        <Route element={<RoleRoute roles={['STUDENT']} />}>
          <Route path="profile" element={<StudentProfilePage />} />
        </Route>
        <Route path="*" element={<Navigate to="/dashboard" replace />} />
      </Route>
    </Routes>
  )
}

export default App
