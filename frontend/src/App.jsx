import {
  ArrowRight,
  Building2,
  CheckCircle2,
  FileCheck2,
  GraduationCap,
  ShieldCheck,
  Sparkles,
  Users,
} from 'lucide-react'
import { BrowserRouter, Link, Navigate, Outlet, Route, Routes } from 'react-router-dom'

import AdminDashboard from './modules/admin/pages/AdminDashboard'
import AgencyTeamPage from './pages/AgencyTeamPage'
import AppShell from './components/AppShell'
import { AuthProvider } from './context/AuthProvider'
import { useAuth } from './context/useAuth'
import ApplicationDetailPage from './pages/ApplicationDetailPage'
import ApplicationFormPage from './pages/ApplicationFormPage'
import ApplicationsPage from './pages/ApplicationsPage'
import CoursesCatalogPage from './pages/CoursesCatalogPage'
import DashboardPage from './pages/DashboardPage'
import DocumentsPage from './pages/DocumentsPage'
import LoginPage from './pages/LoginPage'
import NotFoundPage from './pages/NotFoundPage'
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
  const { role } = useAuth()
  const isAuthenticated = Boolean(role && role !== 'UNSUPPORTED')
  const workspaceHref = isAuthenticated ? getRoleHome(role) : '/login'

  return (
    <div className="website">
      {/* Navigation */}
      <header className="navbar">
        <Link to="/" className="brand">
          <span className="brand-icon">E</span>
          EDUCONNECT
        </Link>

        <nav className="nav-links" aria-label="Landing navigation">
          <a href="#home">Home</a>
          <a href="#portals">Portals</a>
          <a href="#workflow">How It Works</a>
          <a href="#contact">Contact</a>
        </nav>

        <div className="nav-actions">
          {isAuthenticated ? (
            <Link to={workspaceHref} className="nav-login">
              Open Workspace <ArrowRight size={15} />
            </Link>
          ) : (
            <>
              <Link to="/signup" className="secondary-button" style={{ minHeight: '40px', padding: '0 16px' }}>
                Student Sign Up
              </Link>
              <Link to="/login" className="nav-login">
                Sign In <ArrowRight size={15} />
              </Link>
            </>
          )}
        </div>
      </header>

      {/* Hero Section */}
      <section className="hero-section" id="home">
        <div className="hero-content">
          <span className="hero-label">
            <Sparkles size={13} /> VERIFIED ADMISSIONS &amp; DOCUMENT PLATFORM
          </span>

          <h1>
            Trusted University Admissions,
            <span>Verified End to End.</span>
          </h1>

          <p>
            EduConnect brings Students, Education Agencies, Universities, and Platform Admins into
            one auditable admissions workspace — from identity &amp; academic vaulting to verified
            application decisions.
          </p>

          <div className="hero-buttons">
            {isAuthenticated ? (
              <Link to={workspaceHref} className="primary-button">
                Go to Your Workspace <ArrowRight size={16} />
              </Link>
            ) : (
              <>
                <Link to="/signup" className="primary-button">
                  Student Sign Up <ArrowRight size={16} />
                </Link>
                <Link to="/login" className="secondary-button">
                  Portal Sign In
                </Link>
              </>
            )}
          </div>

          <div className="hero-trust-row">
            <span><ShieldCheck size={16} /> Consent-gated agency access</span>
            <span><FileCheck2 size={16} /> Protected document vault</span>
            <span><CheckCircle2 size={16} /> Real-time decision audit trail</span>
          </div>
        </div>

        <div className="hero-visual">
          <div className="visual-card">
            <div className="visual-card-header">
              <div className="visual-icon">
                <GraduationCap size={24} />
              </div>
              <span className="visual-pill">Live Readiness Check</span>
            </div>
            <h3>Application Verification Flow</h3>
            <p>Every submission is validated against course qualification rules and student consent.</p>

            <div className="visual-checklist">
              <div className="visual-check-item">
                <span><CheckCircle2 size={16} /> Student Profile &amp; Identity</span>
                <span className="visual-check-tag">Verified</span>
              </div>
              <div className="visual-check-item">
                <span><CheckCircle2 size={16} /> Academic &amp; English Records</span>
                <span className="visual-check-tag">Matched</span>
              </div>
              <div className="visual-check-item">
                <span><CheckCircle2 size={16} /> Agency Review &amp; Consent</span>
                <span className="visual-check-tag">Approved</span>
              </div>
              <div className="visual-check-item">
                <span><CheckCircle2 size={16} /> University Admissions Queue</span>
                <span className="visual-check-tag">Tracked</span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Stakeholder Portals */}
      <section className="portals-section" id="portals">
        <div className="section-heading">
          <span className="section-label">DEDICATED WORKSPACES</span>
          <h2>Built for Every Admissions Stakeholder</h2>
          <p>
            Role-based portals enforce strict privacy, clear accountability, and zero-friction
            collaboration across the entire admissions lifecycle.
          </p>
        </div>

        <div className="portal-grid">
          <article className="feature-card">
            <div className="feature-icon"><GraduationCap size={22} /></div>
            <h3>Students</h3>
            <p>Own your profile, academic history, and verified document vault with full agency consent control.</p>
            <ul className="feature-bullets">
              <li><CheckCircle2 size={14} /> Explore active universities &amp; courses</li>
              <li><CheckCircle2 size={14} /> Manage identity, education &amp; test scores</li>
              <li><CheckCircle2 size={14} /> One-tap submission confirmation</li>
            </ul>
          </article>

          <article className="feature-card">
            <div className="feature-icon"><Users size={22} /></div>
            <h3>Education Agencies</h3>
            <p>Onboard students with invite codes, verify documents side-by-side, and prepare applications.</p>
            <ul className="feature-bullets">
              <li><CheckCircle2 size={14} /> Side-by-side document verification desk</li>
              <li><CheckCircle2 size={14} /> Multi-counselor team management</li>
              <li><CheckCircle2 size={14} /> Course-matched application builder</li>
            </ul>
          </article>

          <article className="feature-card">
            <div className="feature-icon"><Building2 size={22} /></div>
            <h3>Universities</h3>
            <p>Publish departments, courses, and intakes, then review verified dossiers with duplicate alerts.</p>
            <ul className="feature-bullets">
              <li><CheckCircle2 size={14} /> Institution profile &amp; campus gallery</li>
              <li><CheckCircle2 size={14} /> Course seat &amp; intake window controls</li>
              <li><CheckCircle2 size={14} /> Course-wise admissions review queue</li>
            </ul>
          </article>

          <article className="feature-card">
            <div className="feature-icon"><ShieldCheck size={22} /></div>
            <h3>Platform Admins</h3>
            <p>Onboard and govern partner universities and registered agencies with audit-logged controls.</p>
            <ul className="feature-bullets">
              <li><CheckCircle2 size={14} /> University &amp; agency provisioning</li>
              <li><CheckCircle2 size={14} /> Status governance &amp; password resets</li>
              <li><CheckCircle2 size={14} /> Real-time platform KPIs</li>
            </ul>
          </article>
        </div>
      </section>

      {/* Workflow Section */}
      <section className="workflow-section" id="workflow">
        <div className="section-heading">
          <span className="section-label">HOW IT WORKS</span>
          <h2>Four Clear Steps from Profile to Offer</h2>
          <p>
            Structured readiness checks prevent incomplete submissions and speed up university
            admissions decisions.
          </p>
        </div>

        <div className="workflow-grid">
          <div className="workflow-step-box">
            <span className="workflow-step-num">01</span>
            <h3>Student Onboarding</h3>
            <p>
              Students register, complete personal &amp; academic details, and upload identity and
              education documents into their protected vault.
            </p>
          </div>
          <div className="workflow-step-box">
            <span className="workflow-step-num">02</span>
            <h3>Agency Verification</h3>
            <p>
              Linked counselors inspect uploaded files inline, verify authentic records, or send
              actionable feedback for re-upload.
            </p>
          </div>
          <div className="workflow-step-box">
            <span className="workflow-step-num">03</span>
            <h3>Course-Matched Filing</h3>
            <p>
              Applications are assembled against university qualification rules and submitted with
              explicit student consent.
            </p>
          </div>
          <div className="workflow-step-box">
            <span className="workflow-step-num">04</span>
            <h3>University Decision</h3>
            <p>
              Admissions officers review complete dossiers, check duplicate signals, request extra
              info if needed, and record final decisions.
            </p>
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="footer" id="contact">
        <div className="footer-inner">
          <div>
            <div className="footer-brand">
              <span className="brand-icon">E</span>
              EDUCONNECT
            </div>
            <p>
              Connecting students, agencies, and universities through a transparent, verified
              admissions workflow.
            </p>
          </div>

          <div className="footer-links">
            <Link to="/login">Sign In</Link>
            <Link to="/signup">Student Sign Up</Link>
            <a href="#portals">Portals</a>
            <a href="#workflow">How It Works</a>
          </div>
        </div>

        <div className="footer-bottom">
          <span>© 2026 EDUCONNECT. All rights reserved.</span>
          <span>Secure Session &amp; Protected Document Storage</span>
        </div>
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
          <Route path="/courses" element={<CoursesCatalogPage />} />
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

      <Route path="*" element={<NotFoundPage />} />
    </Routes>
  )
}

export default App
