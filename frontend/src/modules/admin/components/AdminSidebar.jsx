import { NavLink, useNavigate } from 'react-router-dom'

import { useAuth } from '../../../context/useAuth'
import { signOut } from '../../../services/authService'

function AdminSidebar() {
  const { user, refresh } = useAuth()
  const navigate = useNavigate()

  async function handleSignOut() {
    await signOut()
    await refresh()
    navigate('/login', { replace: true })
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
          to="/admin/agents"
          className={({ isActive }) => `admin-nav-link ${isActive ? 'active' : ''}`}
        >
          <span className="menu-icon">👤</span>
          Agents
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

        <button
          type="button"
          onClick={handleSignOut}
          className="admin-nav-link"
          style={{
            background: 'rgba(255,255,255,0.12)',
            border: 0,
            cursor: 'pointer',
            marginBottom: 0,
          }}
        >
          Sign out
        </button>
      </div>
    </aside>
  )
}

export default AdminSidebar