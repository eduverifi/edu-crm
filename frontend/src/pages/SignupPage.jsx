import { ArrowRight, CheckCircle2, Eye, EyeOff, UserRoundPlus } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'

import { getRoleHome } from '../App'
import { LoadingState } from '../components/Feedback'
import { useAuth } from '../context/useAuth'
import { signUp } from '../services/authService'
import UnsupportedRolePage from './UnsupportedRolePage'

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export default function SignupPage() {
  const { loading, role, refresh } = useAuth()
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const [details, setDetails] = useState({
    first_name: '',
    last_name: '',
    email: '',
    invite_code: (searchParams.get('code') || searchParams.get('agency') || '').trim().toUpperCase(),
    password1: '',
    password2: '',
  })
  const [fieldErrors, setFieldErrors] = useState({})
  const [error, setError] = useState('')
  const [success, setSuccess] = useState(null)
  const [submitting, setSubmitting] = useState(false)
  const [showPassword1, setShowPassword1] = useState(false)
  const [showPassword2, setShowPassword2] = useState(false)

  useEffect(() => {
    if (role && role !== 'UNSUPPORTED') {
      navigate(getRoleHome(role), { replace: true })
    }
  }, [role, navigate])

  if (loading) return <LoadingState label="Checking your secure session…" />
  if (role === 'UNSUPPORTED') return <UnsupportedRolePage />
  if (role) return <LoadingState label="Opening your workspace…" />

  function updateField(event) {
    const { name, value } = event.target
    setDetails((current) => ({
      ...current,
      [name]: name === 'invite_code' ? value.toUpperCase() : value,
    }))
    setFieldErrors((current) => {
      if (!current[name]) return current
      const next = { ...current }
      delete next[name]
      return next
    })
  }
  async function handleSubmit(event) {
    event.preventDefault()
    setError('')
    const validationErrors = {}
    if (!details.first_name.trim()) {
      validationErrors.first_name = ['First name is required.']
    }
    if (!EMAIL_REGEX.test(details.email.trim())) {
      validationErrors.email = ['Enter a valid email address.']
    }
    if (details.password1.length < 8) {
      validationErrors.password1 = ['Password must be at least 8 characters.']
    }
    if (!details.password2) {
      validationErrors.password2 = ['Please confirm your password.']
    } else if (details.password1 !== details.password2) {
      validationErrors.password2 = ['Passwords do not match.']
    }
    if (Object.keys(validationErrors).length) {
      setFieldErrors(validationErrors)
      setError('Please correct the highlighted sign-up fields.')
      return
    }
    setFieldErrors({})
    setSubmitting(true)
    try {
      const response = await signUp({
        ...details,
        first_name: details.first_name.trim(),
        last_name: details.last_name.trim(),
        email: details.email.trim(),
      })
      if (response.authenticated) {
        const identity = await refresh({ silent: true })
        navigate(getRoleHome(identity?.role || 'STUDENT'), { replace: true })
        return
      }
      setSuccess(response)
    } catch (requestError) {
      setError(requestError.message)
      setFieldErrors(requestError.payload?.errors || {})
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <main className="login-page">
      <section className="login-card signup-card">
        <div className="brand login-brand">
          <span className="brand-mark">E</span>
          <span>
            <strong>EduConnect</strong>
            <small>ADMISSIONS PORTAL</small>
          </span>
        </div>

        {success ? (
          <div className="signup-success" role="status">
            <div className="login-icon"><CheckCircle2 size={25} /></div>
            <p className="eyebrow">SIGN-UP COMPLETE</p>
            <h1>Account created</h1>
            <p className="muted-copy">{success.detail}</p>
            <p className="auth-email">{success.email}</p>
            <p className="login-footnote">
              You can sign in now with the email address and password you registered.
            </p>
            <Link className="primary-button login-submit" to="/login">
              Sign in <ArrowRight size={17} />
            </Link>
          </div>
        ) : (
          <>
            <div className="login-icon"><UserRoundPlus size={25} /></div>
            <p className="eyebrow">GET STARTED</p>
            <h1>Create a student account</h1>
            <p className="muted-copy">
              Sign up as a student and start using your account right away.
            </p>

            {error && <div className="auth-alert" role="alert">{error}</div>}

            <form className="auth-form" noValidate onSubmit={handleSubmit}>
              <div className="auth-name-fields">
                <label className="form-field" htmlFor="signup-first-name">
                  <span>First name <b>*</b></span>
                  <input
                    autoComplete="given-name"
                    id="signup-first-name"
                    name="first_name"
                    onChange={updateField}
                    required
                    value={details.first_name}
                  />
                  {fieldErrors.first_name?.[0] && (
                    <small className="auth-field-error">{fieldErrors.first_name[0]}</small>
                  )}
                </label>
                <label className="form-field" htmlFor="signup-last-name">
                  <span>Last name</span>
                  <input
                    autoComplete="family-name"
                    id="signup-last-name"
                    name="last_name"
                    onChange={updateField}
                    value={details.last_name}
                  />
                  {fieldErrors.last_name?.[0] && (
                    <small className="auth-field-error">{fieldErrors.last_name[0]}</small>
                  )}
                </label>
              </div>
              <label className="form-field" htmlFor="signup-email">
                <span>Email address <b>*</b></span>
                <input
                  autoComplete="email"
                  id="signup-email"
                  name="email"
                  onChange={updateField}
                  required
                  type="email"
                  value={details.email}
                />
                {fieldErrors.email?.[0] && (
                  <small className="auth-field-error">{fieldErrors.email[0]}</small>
                )}
              </label>
              <label className="form-field" htmlFor="signup-invite-code">
                <span>Agency invite code (optional)</span>
                <input
                  id="signup-invite-code"
                  name="invite_code"
                  onChange={updateField}
                  placeholder="e.g. AGY7K4M2"
                  value={details.invite_code}
                />
                {fieldErrors.invite_code?.[0] && (
                  <small className="auth-field-error">{fieldErrors.invite_code[0]}</small>
                )}
              </label>
              <label className="form-field" htmlFor="signup-password">
                <span>Password <b>*</b></span>
                <div className="password-input-wrap">
                  <input
                    autoComplete="new-password"
                    id="signup-password"
                    name="password1"
                    minLength={8}
                    onChange={updateField}
                    required
                    type={showPassword1 ? 'text' : 'password'}
                    value={details.password1}
                  />
                  <button
                    type="button"
                    className="password-toggle-btn"
                    aria-label={showPassword1 ? 'Hide password' : 'Show password'}
                    onClick={() => setShowPassword1((prev) => !prev)}
                  >
                    {showPassword1 ? <EyeOff size={17} /> : <Eye size={17} />}
                  </button>
                </div>
                {fieldErrors.password1?.[0] && (
                  <small className="auth-field-error">{fieldErrors.password1[0]}</small>
                )}
              </label>
              <label className="form-field" htmlFor="signup-password-confirm">
                <span>Confirm password <b>*</b></span>
                <div className="password-input-wrap">
                  <input
                    autoComplete="new-password"
                    id="signup-password-confirm"
                    name="password2"
                    minLength={8}
                    onChange={updateField}
                    required
                    type={showPassword2 ? 'text' : 'password'}
                    value={details.password2}
                  />
                  <button
                    type="button"
                    className="password-toggle-btn"
                    aria-label={showPassword2 ? 'Hide confirmation password' : 'Show confirmation password'}
                    onClick={() => setShowPassword2((prev) => !prev)}
                  >
                    {showPassword2 ? <EyeOff size={17} /> : <Eye size={17} />}
                  </button>
                </div>
                {fieldErrors.password2?.[0] && (
                  <small className="auth-field-error">{fieldErrors.password2[0]}</small>
                )}
              </label>
              <button className="primary-button login-submit" disabled={submitting} type="submit">
                {submitting ? 'Creating account…' : 'Create account'} <ArrowRight size={17} />
              </button>
            </form>

            <p className="auth-switch">
              Already registered? <Link to="/login">Sign in</Link> · <Link to="/">Home</Link>
            </p>
          </>
        )}
      </section>
    </main>
  )
}
