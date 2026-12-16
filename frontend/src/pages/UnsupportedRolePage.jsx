import { useState } from 'react'
import { useNavigate } from 'react-router-dom'

import { useAuth } from '../context/useAuth'
import { signOut } from '../services/authService'

export default function UnsupportedRolePage() {
  const { user, refresh } = useAuth()
  const navigate = useNavigate()
  const [error, setError] = useState('')
  const [submitting, setSubmitting] = useState(false)

  async function handleSignOut() {
    setError('')
    setSubmitting(true)
    try {
      await signOut()
      await refresh({ silent: true })
      navigate('/login', { replace: true })
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <main className="login-page">
      <section className="login-card">
        <div className="brand login-brand">
          <span className="brand-mark">E</span>
          <span><strong>EduConnect</strong><small>STUDENT CRM</small></span>
        </div>
        <p className="eyebrow">ACCOUNT WORKSPACE</p>
        <h1>This workspace isn’t available yet</h1>
        <p className="muted-copy">
          The {user?.role?.toLowerCase() || 'current'} account type does not have
          a frontend workspace enabled. Sign out and use a supported account.
        </p>
        {error && <div className="auth-alert" role="alert">{error}</div>}
        <button
          className="primary-button login-submit"
          disabled={submitting}
          onClick={handleSignOut}
          type="button"
        >
          {submitting ? 'Signing out…' : 'Sign out'}
        </button>
      </section>
    </main>
  )
}
