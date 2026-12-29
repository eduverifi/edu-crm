import { useState } from 'react'
import { Briefcase, Building2, LayoutDashboard, LogOut, X } from 'lucide-react'
import { NavLink, useNavigate } from 'react-router-dom'

import { useAuth } from '../../../context/useAuth'
import { signOut } from '../../../services/authService'

function AdminSidebar({ open = false, onClose }) {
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
    <>
      {open && (
        <button
          type="button"
          className="admin-sidebar-backdrop"
          aria-label="Close navigation"
          onClick={onClose}
        />
      )}
      <aside className={`admin-sidebar${open ? ' is-open' : ''}`}>
        <div className="admin-brand" style={{ justifyContent: 'space-between' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <span className="admin-brand-icon">E</span>
            <span>EDUCONNECT</span>
          </div>
          {onClose && (
            <button
              type="button"
              className="admin-mobile-menu-btn"
              style={{ background: 'rgba(255,255,255,0.12)', color: '#fff', border: 0 }}
              aria-label="Close navigation"
              onClick={onClose}
            >
              <X size={18} />
            </button>
          )}
        </div>

        <div className="sidebar-menu">
          <p className="sidebar-label">MAIN MENU</p>

          <NavLink
            to="/admin/dashboard"
            end
            onClick={onClose}
            className={({ isActive }) => `admin-nav-link ${isActive ? 'active' : ''}`}
          >
            <LayoutDashboard size={18} />
            <span>Dashboard</span>
          </NavLink>

          <p className="sidebar-label">STAKEHOLDERS</p>

          <NavLink
            to="/admin/universities"
            onClick={onClose}
            className={({ isActive }) => `admin-nav-link ${isActive ? 'active' : ''}`}
          >
            <Building2 size={18} />
            <span>Universities</span>
          </NavLink>

          <NavLink
            to="/admin/agencies"
            onClick={onClose}
            className={({ isActive }) => `admin-nav-link ${isActive ? 'active' : ''}`}
          >
            <Briefcase size={18} />
            <span>Agencies</span>
          </NavLink>
        </div>

        <div
          className="admin-sidebar-footer"
          style={{ flexDirection: 'column', alignItems: 'stretch', gap: '12px' }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <div className="admin-avatar">
              {(user?.name || user?.email || 'A').slice(0, 1).toUpperCase()}
            </div>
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
            <LogOut size={17} />
            <span>{signingOut ? 'Signing out…' : 'Sign out'}</span>
          </button>
        </div>
      </aside>
    </>
  )
}

export default AdminSidebar
