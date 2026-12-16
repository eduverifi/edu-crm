import { useState } from 'react'
import { NavLink, useNavigate } from 'react-router-dom'

import { useAuth } from '../../../context/useAuth'
import { signOut } from '../../../services/authService'

function AdminSidebar() {
  const { user, refresh } = useAuth()
  const navigate = useNavigate()
  const [signingOut, setSigningOut] = useState(false)
  const [logoutError, setLogoutError] = useState('')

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
    <aside className="admin-sidebar">
      <div className="admin-brand">
        <span className="admin-brand-icon">E</span>
        <span>EDUCONNECT</span>
      </div>

      <div className="sidebar-menu">
        <p className="sidebar-label">MAIN MENU</p>

        <NavLink
          to="/admin/dashboard"
          end
          className={({ isActive }) => `admin-nav-link ${isActive ? 'active' : ''}`}
        >
          <span className="menu-icon">▦</span>
          Dashboard
        </NavLink>

        <p className="sidebar-label">STAKEHOLDERS</p>

        <NavLink
          to="/admin/universities"
          className={({ isActive }) => `admin-nav-link ${isActive ? 'active' : ''}`}
        >
          <span className="menu-icon">🏛</span>
          Universities
        </NavLink>

        <NavLink
          to="/admin/agencies"
          className={({ isActive }) => `admin-nav-link ${isActive ? 'active' : ''}`}
        >
          <span className="menu-icon">🏢</span>
          Agencies
        </NavLink>
      </div>

      <div
        className="admin-sidebar-footer"
        style={{ flexDirection: 'column', alignItems: 'stretch', gap: '12px' }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
          <div className="admin-avatar">A</div>
          <div className="admin-user-info">
            <strong>{user?.name || 'Administrator'}</strong>
            <span>{user?.email || 'Platform Admin'}</span>
          </div>
        </div>

        {logoutError && (
          <p style={{ color: '#ffd4d4', fontSize: '12px', margin: 0 }} role="alert">
            {logoutError}
          </p>
        )}

        <button
          type="button"
          disabled={signingOut}
          onClick={handleSignOut}
          className="admin-nav-link"
          style={{
            background: 'rgba(255,255,255,0.12)',
            border: 0,
            cursor: signingOut ? 'wait' : 'pointer',
            marginBottom: 0,
          }}
        >
          {signingOut ? 'Signing out…' : 'Sign out'}
        </button>
      </div>
    </aside>
  )
}

export default AdminSidebar