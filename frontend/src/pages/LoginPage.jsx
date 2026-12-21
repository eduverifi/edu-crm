import { ArrowRight, Eye, EyeOff, ShieldCheck } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'

import { getRoleHome } from '../App'
import { LoadingState } from '../components/Feedback'
import { useAuth } from '../context/useAuth'
import { signIn } from '../services/authService'
import UnsupportedRolePage from './UnsupportedRolePage'

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export default function LoginPage() {
  const { loading, error: sessionError, role, refresh } = useAuth()
  const navigate = useNavigate()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [fieldErrors, setFieldErrors] = useState({})
  const [submitting, setSubmitting] = useState(false)
  const [showPassword, setShowPassword] = useState(false)
   

  useEffect(() => {
    if (role && role !== 'UNSUPPORTED') {
      navigate(getRoleHome(role), { replace: true })
    }
  }, [role, navigate])

  if (loading) return <LoadingState label="Checking your secure session…" />
  if (role === 'UNSUPPORTED') return <UnsupportedRolePage />
  if (role) return <LoadingState label="Opening your workspace…" />



   async function handleSubmit(event) {
    event.preventDefault()
    setError('')
    const validationErrors = {}
    if (!EMAIL_REGEX.test(email.trim())) {
      validationErrors.login = ['Enter a valid email address.']
    }
    if (!password) {
      validationErrors.password = ['Password is required.']
    }
    if (Object.keys(validationErrors).length) {
      setFieldErrors(validationErrors)
      setError('Please enter your email address and password.')
      return
    }
    setFieldErrors({})
    setSubmitting(true)
    try {
      const result = await signIn({ email: email.trim(), password })
      const identity = await refresh({ silent: true })
      const targetRole = identity?.role || result?.user?.role
      if (targetRole && targetRole !== 'UNSUPPORTED') {
        navigate(getRoleHome(targetRole), { replace: true })
      }
    } catch (requestError) {
      setError(requestError.message)
      setFieldErrors(requestError.payload?.errors || {})
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <main className="login-page">
      <section className="login-card">
        <div className="brand login-brand">
          <span className="brand-mark">E</span>
          <span>
            <strong>EduConnect</strong>
            <small>ADMISSIONS PORTAL</small>
          </span>
        </div>
        <div className="login-icon"><ShieldCheck size={25} /></div>
        <p className="eyebrow">WELCOME BACK</p>
        <h1>Sign in to your workspace</h1>
        <p className="muted-copy">
          Use your email address and password to continue.
        </p>

        {(sessionError || error) && (
          <div className="auth-alert" role="alert">
            {error || sessionError}
          </div>
        )}

        <form className="auth-form" noValidate onSubmit={handleSubmit}>
          <label className="form-field" htmlFor="login-email">
            <span>Email address <b>*</b></span>
            <input
              autoComplete="email"
              id="login-email"
              name="email"
              onChange={(event) => setEmail(event.target.value)}
              required
              type="email"
              value={email}
            />
            {fieldErrors.login?.[0] && (
              <small className="auth-field-error">{fieldErrors.login[0]}</small>
            )}
          </label>
          <label className="form-field" htmlFor="login-password">
            <span>Password <b>*</b></span>
            <div className="password-input-wrap">
              <input
                autoComplete="current-password"
                id="login-password"
                name="password"
                onChange={(event) => setPassword(event.target.value)}
                required
                type={showPassword ? 'text' : 'password'}
                value={password}
              />
              <button
                type="button"
                className="password-toggle-btn"
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                onClick={() => setShowPassword((prev) => !prev)}
              >
                {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
              </button>
            </div>
            {fieldErrors.password?.[0] && (
              <small className="auth-field-error">{fieldErrors.password[0]}</small>
            )}
          </label>
          <button className="primary-button login-submit" disabled={submitting} type="submit">
            {submitting ? 'Signing in…' : 'Sign in'} <ArrowRight size={17} />
          </button>
        </form>

        <p className="auth-switch">
          New to EduConnect? <Link to="/signup">Create a student account</Link> · <Link to="/">Home</Link>
        </p>
        <p className="login-footnote">
          Students, Agency counselors, Universities, and Admins all sign in here with their assigned email.
        </p>
      </section>
    </main>
  )
}