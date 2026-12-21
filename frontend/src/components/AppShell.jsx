import { useState } from 'react'
import {
  Activity,
  BookOpen,
  Building2,
  Compass,
  Layers,
  LayoutDashboard,
  LogOut,
  Menu,
  Users,
  X,
} from 'lucide-react'
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'

import GlobalAlertBar from './GlobalAlertBar'
import { useAuth } from '../context/useAuth'
import { signOut } from '../services/authService'

const pageTitles = {
  '/dashboard': 'Overview',
  '/courses': 'Explore courses',
  '/students': 'Students',
  '/agency/team': 'Agents',
  '/profile': 'My profile',
  '/applications': 'Applications',
  '/applications/new': 'New application',
  '/documents': 'Documents',
  '/university/dashboard': 'University dashboard',
  '/university/profile': 'University profile',
  '/university/departments': 'Departments',
  '/university/courses': 'Courses',
}

export default function AppShell() {
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const [logoutError, setLogoutError] = useState('')
  const [signingOut, setSigningOut] = useState(false)
  const { role, profile, user, refresh } = useAuth()
  const location = useLocation()
  const navigate = useNavigate()
  const displayName =
    `${profile?.first_name || ''} ${profile?.last_name || ''}`.trim() ||
    user?.name ||
    user?.email ||
    'Account'
  const avatarInitial = (
    profile?.first_name || user?.name || user?.email || role || 'U'
  ).slice(0, 1).toUpperCase()
  const title =
    pageTitles[location.pathname] ||
    (location.pathname === '/profile/edit'
      ? 'Edit my profile'
      : location.pathname.startsWith('/applications/') && location.pathname.endsWith('/review')
        ? 'Review application'
        : location.pathname.startsWith('/applications/') && location.pathname.endsWith('/edit')
          ? 'Edit application'
          : location.pathname.startsWith('/students/')
            ? 'Student profile'
            : location.pathname.startsWith('/applications/')
              ? 'Application details'
              : 'Workspace')

  const navigation =
    role === 'AGENT'
      ? [
          { to: '/dashboard', label: 'Overview', icon: LayoutDashboard },
          { to: '/courses', label: 'Explore courses', icon: Compass },
          { to: '/students', label: 'My students', icon: Users },
          { to: '/documents', label: 'Documents', icon: BookOpen },
          { to: '/applications', label: 'Applications', icon: Activity },
          ...(user?.agency_role === 'OWNER'
            ? [{ to: '/agency/team', label: 'Agents', icon: Users }]
            : []),
        ]
      : role === 'UNIVERSITY'
        ? [
            { to: '/university/dashboard', label: 'Dashboard', icon: LayoutDashboard },
            { to: '/university/profile', label: 'Profile', icon: Building2 },
            { to: '/university/departments', label: 'Departments', icon: Layers },
            { to: '/university/courses', label: 'Courses', icon: BookOpen },
            { to: '/applications', label: 'Applications', icon: Activity },
          ]
        : [
            { to: '/dashboard', label: 'Overview', icon: LayoutDashboard },
            { to: '/courses', label: 'Explore courses', icon: Compass },
            { to: '/profile', label: 'My profile', icon: Users },
            { to: '/applications', label: 'My applications', icon: Activity },
            { to: '/documents', label: 'My documents', icon: BookOpen },
          ]

  async function handleSignOut() {
    setLogoutError('')
    setSigningOut(true)
    try {
      await signOut()
      await refresh({ silent: true })
      navigate('/login', { replace: true })
    } catch (error) {
      setLogoutError(error.message)
    } finally {
      setSigningOut(false)
    }
  }

  return (
    <div className="app-shell">
      {sidebarOpen && (
        <button
          className="sidebar-backdrop"
          aria-label="Close navigation"
          onClick={() => setSidebarOpen(false)}
        />
      )}
      <aside className={`sidebar ${sidebarOpen ? 'sidebar-open' : ''}`}>
        <div className="brand">
          <span className="brand-mark">E</span>
          <span>
            <strong>EduConnect</strong>
            <small>ADMISSIONS PORTAL</small>
          </span>
          <button
            className="icon-button sidebar-close"
            aria-label="Close navigation"
            onClick={() => setSidebarOpen(false)}
          >
            <X size={19} />
          </button>
        </div>

        <div className="nav-caption">WORKSPACE</div>
        <nav className="side-nav" aria-label="Main navigation">
          {navigation.map(({ to, label, icon: Icon }) => (
            <NavLink
              className={({ isActive }) =>
                `nav-item${isActive ? ' nav-active' : ''}`
              }
              key={to}
              onClick={() => setSidebarOpen(false)}
              to={to}
              end={to === '/students' || to === '/applications'}
            >
              <Icon size={18} />
              <span>{label}</span>
            </NavLink>
          ))}
        </nav>

        <div className="sidebar-bottom">
          {logoutError && <p className="logout-error" role="alert">{logoutError}</p>}
          <button
            className="nav-item signout-link"
            disabled={signingOut}
            onClick={handleSignOut}
            type="button"
          >
            <LogOut size={18} />
            <span>{signingOut ? 'Signing out…' : 'Sign out'}</span>
          </button>
        </div>
      </aside>

      <main className="main-area">
        <header className="topbar">
          <button
            className="icon-button menu-button"
            aria-label="Open navigation"
            onClick={() => setSidebarOpen(true)}
          >
            <Menu size={21} />
          </button>
          <div className="breadcrumbs">
            <span>Workspace</span>
            <span className="breadcrumb-divider">/</span>
            <strong>{title}</strong>
          </div>
          <div className="topbar-user">
            <div className="avatar">{avatarInitial}</div>
            <div className="topbar-user-copy">
              <strong>{displayName}</strong>
              <span>{user?.role?.toLowerCase() || role?.toLowerCase()}</span>
            </div>
          </div>
        </header>
        <GlobalAlertBar />
        <div className="page-content">
          <Outlet />
        </div>
      </main>
    </div>
  )
}
