
import { NavLink } from 'react-router-dom'

function AdminSidebar() {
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
          className={({ isActive }) =>
            `admin-nav-link ${isActive ? 'active' : ''}`
          }
        >
          <span className="menu-icon">▦</span>
          Dashboard
        </NavLink>

        <p className="sidebar-label">UNIVERSITY MANAGEMENT</p>

        <div className="admin-nav-placeholder">
          <span className="menu-icon">🏛</span>
          Universities
          <span className="coming-soon">Soon</span>
        </div>

        <div className="admin-nav-placeholder">
          <span className="menu-icon">＋</span>
          Add University
          <span className="coming-soon">Soon</span>
        </div>

        <p className="sidebar-label">ACCOUNT</p>

        <div className="admin-nav-placeholder">
          <span className="menu-icon">⚙</span>
          Settings
          <span className="coming-soon">Soon</span>
        </div>

      </div>

      <div className="admin-sidebar-footer">
        <div className="admin-avatar">A</div>

        <div className="admin-user-info">
          <strong>Administrator</strong>
          <span>Platform Admin</span>
        </div>
      </div>

    </aside>
  )
}

export default AdminSidebar
