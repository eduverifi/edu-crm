import { ArrowLeft, Compass, Home } from 'lucide-react'
import { Link } from 'react-router-dom'

import { getRoleHome } from '../App'
import { useAuth } from '../context/useAuth'

export default function NotFoundPage() {
  const { role } = useAuth()
  const homePath = role && role !== 'UNSUPPORTED' ? getRoleHome(role) : '/'

  return (
    <main className="login-page">
      <section className="login-card not-found-card">
        <div className="brand login-brand" style={{ justifyContent: 'center' }}>
          <span className="brand-mark">E</span>
          <span>
            <strong>EduConnect</strong>
            <small>ADMISSIONS PORTAL</small>
          </span>
        </div>
        <div className="login-icon" style={{ margin: '26px auto 14px' }}>
          <Compass size={26} />
        </div>
        <div className="not-found-code">404</div>
        <h1>Page not found</h1>
        <p className="muted-copy" style={{ marginBottom: '22px' }}>
          The page you are looking for does not exist or may have been moved.
        </p>
        <div style={{ display: 'flex', gap: '10px', justifyContent: 'center', flexWrap: 'wrap' }}>
          <Link className="primary-button" to={homePath}>
            <Home size={16} /> {role ? 'Back to Workspace' : 'Go to Home'}
          </Link>
          {!role && (
            <Link className="secondary-button" to="/login">
              <ArrowLeft size={16} /> Sign In
            </Link>
          )}
        </div>
      </section>
    </main>
  )
}
