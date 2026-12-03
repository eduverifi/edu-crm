import { BrowserRouter, Navigate, Outlet, Route, Routes } from 'react-router-dom'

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
