import { BrowserRouter, Navigate, Outlet, Route, Routes } from 'react-router-dom'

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
import UnavailablePage from './pages/UnavailablePage'
import UnsupportedRolePage from './pages/UnsupportedRolePage'
import './App.css'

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
          <Route path="applications/new" element={<ApplicationFormPage />} />
        </Route>
        <Route element={<RoleRoute roles={['AGENT', 'STUDENT']} />}>
          <Route path="applications" element={<ApplicationsPage />} />
          <Route path="applications/:id" element={<ApplicationDetailPage />} />
          <Route path="documents" element={<DocumentsPage />} />
          <Route path="universities" element={<UnavailablePage title="University management" requirements={['University and course models', 'Authorized list/detail APIs', 'Backend role and object permissions']} />} />
        </Route>
        <Route element={<RoleRoute roles={['STUDENT']} />}>
          <Route path="profile" element={<StudentProfilePage />} />
        </Route>
        <Route path="*" element={<Navigate to="/dashboard" replace />} />
      </Route>
    </Routes>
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

export default App
