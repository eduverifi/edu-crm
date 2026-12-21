import { useCallback, useEffect, useMemo, useState } from 'react'
import { ArrowUpRight, Copy, Plus, Search, UserCheck, UserPlus, Users } from 'lucide-react'
import { Link } from 'react-router-dom'

import { EmptyState, ErrorState, LoadingState, SuccessBanner } from '../components/Feedback'
import StatusBadge from '../components/StatusBadge'
import { countryOptions } from '../constants/countries'
import { useAuth } from '../context/useAuth'
import { getAgencyLinks, onboardOrLinkStudent } from '../services/studentService'

const emptyOnboardForm = {
  email_address: '',
  first_name: '',
  last_name: '',
  mobile_number: '',
  country: '',
  document_type: 'PASSPORT',
  issuing_country: '',
  document_number: '',
}

export default function StudentsPage() {
  const { user } = useAuth()
  const [links, setLinks] = useState([])
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState('ALL')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [copiedInvite, setCopiedInvite] = useState(false)

  const [showAddForm, setShowAddForm] = useState(false)
  const [form, setForm] = useState(emptyOnboardForm)
  const [submitting, setSubmitting] = useState(false)
  const [actionError, setActionError] = useState('')
  const [actionSuccess, setActionSuccess] = useState('')

  const load = useCallback(async ({ silent = false } = {}) => {
    if (!silent) setLoading(true)
    setError('')
    try {
      setLinks(await getAgencyLinks())
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      if (!silent) setLoading(false)
    }
  }, [])

  useEffect(() => {
    load()
  }, [load])

  async function handleOnboardOrLink(event) {
    event.preventDefault()
    setActionError('')
    setActionSuccess('')
    const email = form.email_address.trim()
    const docNumber = form.document_number.trim()
    const mobile = form.mobile_number.trim()
    if (!email && !docNumber) {
      setActionError('Enter an email address or ID / passport number.')
      return
    }
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      setActionError('Enter a valid email address.')
      return
    }
    if (mobile) {
      const digits = mobile.replace(/\D/g, '')
      if (!/^\+?[\d\s().-]{7,25}$/.test(mobile) || digits.length < 7 || digits.length > 15) {
        setActionError('Enter a valid mobile number (7 to 15 digits).')
        return
      }
    }
    if (docNumber && form.document_type === 'PASSPORT' && !form.issuing_country.trim()) {
      setActionError('Issuing country is required when entering a passport number.')
      return
    }
    setSubmitting(true)
    try {
      const result = await onboardOrLinkStudent({
        ...form,
        email_address: email,
        first_name: form.first_name.trim(),
        last_name: form.last_name.trim(),
        mobile_number: mobile,
        document_number: docNumber,
      })
      setActionSuccess(result.detail || 'Student processed successfully.')
      setForm(emptyOnboardForm)
      setShowAddForm(false)
      await load({ silent: true })
    } catch (requestError) {
      setActionError(requestError.message)
    } finally {
      setSubmitting(false)
    }
  }

  const filtered = useMemo(() => {
    const needle = search.trim().toLowerCase()
    return links.filter((link) => {
      const matchesStatus = statusFilter === 'ALL' || link.status === statusFilter
      const matchesQuery =
        !needle ||
        [link.student_name, link.student_email, link.student]
          .filter(Boolean)
          .join(' ')
          .toLowerCase()
          .includes(needle)
      return matchesStatus && matchesQuery
    })
  }, [links, search, statusFilter])

  const approvedCount = links.filter((l) => l.status === 'APPROVED').length
  const pendingCount = links.filter((l) => l.status === 'PENDING').length
  const otherCount = links.length - approvedCount - pendingCount
  const inviteUrl = user?.agency_invite_code
    ? `${window.location.origin}/signup?code=${encodeURIComponent(user.agency_invite_code)}`
    : ''

  async function copyInviteUrl() {
    if (!inviteUrl) return
    try {
      await navigator.clipboard.writeText(inviteUrl)
      setCopiedInvite(true)
      setTimeout(() => setCopiedInvite(false), 2000)
    } catch {
      setCopiedInvite(false)
    }
  }

  if (loading) return <LoadingState label="Loading your students…" />
  if (error) return <ErrorState message={error} onRetry={() => load()} />

  return (
    <div className="page-stack">
      <section className="page-heading">
        <div>
          <p className="eyebrow">STUDENT MANAGEMENT</p>
          <h1>My Students</h1>
          <p className="muted-copy">
            Add a new student or send a link request by email or passport number if they already have an account.
          </p>
        </div>
        <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
          {inviteUrl && (
            <button type="button" className="secondary-button" onClick={copyInviteUrl}>
              <Copy size={16} /> {copiedInvite ? 'Invite Link Copied!' : `Invite Link (${user.agency_invite_code})`}
            </button>
          )}
          <button
            className="primary-button"
            type="button"
            onClick={() => {
              setShowAddForm((open) => !open)
              setActionError('')
            }}
          >
            <Plus size={17} /> {showAddForm ? 'Close Form' : 'Add or Link Student'}
          </button>
        </div>
      </section>

      <section className="stat-grid" style={{ gridTemplateColumns: 'repeat(3, minmax(0, 1fr))' }} aria-label="Student link summary">
        <article className="stat-card">
          <div className="stat-icon"><UserCheck size={20} /></div>
          <div className="stat-card-copy">
            <span>Approved Students</span>
            <strong>{approvedCount}</strong>
            <small>Full dossier &amp; application access</small>
          </div>
        </article>
        <article className="stat-card">
          <div className="stat-icon"><UserPlus size={20} /></div>
          <div className="stat-card-copy">
            <span>Pending Consent</span>
            <strong>{pendingCount}</strong>
            <small>Awaiting student approval</small>
          </div>
        </article>
        <article className="stat-card">
          <div className="stat-icon"><Users size={20} /></div>
          <div className="stat-card-copy">
            <span>Total Links</span>
            <strong>{links.length}</strong>
            <small>{otherCount} rejected or revoked</small>
          </div>
        </article>
      </section>

      {actionError && <div className="inline-error" role="alert">{actionError}</div>}
      <SuccessBanner message={actionSuccess} onDismiss={() => setActionSuccess('')} />

      {showAddForm && (
        <form className="panel student-form form-container" noValidate onSubmit={handleOnboardOrLink}>
          <div className="panel-heading">
            <div>
              <h2>Add or Link Student</h2>
              <p>If an existing student matches this email or identity document, a link request will be sent for their approval.</p>
            </div>
          </div>
          <div className="form-grid">
            <label className="form-field" htmlFor="onboard-email">
              <span>Email address</span>
              <input
                id="onboard-email"
                type="email"
                placeholder="student@example.com"
                value={form.email_address}
                onChange={(e) => setForm({ ...form, email_address: e.target.value })}
              />
            </label>
            <label className="form-field" htmlFor="onboard-first">
              <span>First name (required for new student)</span>
              <input
                id="onboard-first"
                placeholder="First name"
                value={form.first_name}
                onChange={(e) => setForm({ ...form, first_name: e.target.value })}
              />
            </label>
            <label className="form-field" htmlFor="onboard-last">
              <span>Last name</span>
              <input
                id="onboard-last"
                placeholder="Last name"
                value={form.last_name}
                onChange={(e) => setForm({ ...form, last_name: e.target.value })}
              />
            </label>
            <label className="form-field" htmlFor="onboard-mobile">
              <span>Mobile number</span>
              <input
                id="onboard-mobile"
                placeholder="+91 98765 43210"
                value={form.mobile_number}
                onChange={(e) => setForm({ ...form, mobile_number: e.target.value })}
              />
            </label>
            <label className="form-field" htmlFor="onboard-country">
              <span>Country</span>
              <select
                id="onboard-country"
                value={form.country}
                onChange={(e) => setForm({ ...form, country: e.target.value })}
              >
                {countryOptions.map(([optValue, optLabel]) => (
                  <option key={optValue} value={optValue}>{optLabel}</option>
                ))}
              </select>
            </label>
            <label className="form-field" htmlFor="onboard-doc-type">
              <span>Primary ID type</span>
              <select
                id="onboard-doc-type"
                value={form.document_type}
                onChange={(e) => setForm({ ...form, document_type: e.target.value })}
              >
                <option value="PASSPORT">Passport</option>
                <option value="NATIONAL_ID">National ID</option>
                <option value="BIRTH_CERTIFICATE">Birth Certificate</option>
                <option value="OTHER">Other</option>
              </select>
            </label>
            <label className="form-field" htmlFor="onboard-doc-country">
              <span>
                ID issuing country
                {form.document_number.trim() && form.document_type === 'PASSPORT' && (
                  <b aria-hidden="true"> *</b>
                )}
              </span>
              <select
                id="onboard-doc-country"
                value={form.issuing_country}
                onChange={(e) => setForm({ ...form, issuing_country: e.target.value })}
              >
                {countryOptions.map(([optValue, optLabel]) => (
                  <option key={optValue} value={optValue}>{optLabel}</option>
                ))}
              </select>
            </label>
            <label className="form-field" htmlFor="onboard-doc-number">
              <span>ID / Passport number</span>
              <input
                id="onboard-doc-number"
                placeholder="Document number"
                value={form.document_number}
                onChange={(e) => setForm({ ...form, document_number: e.target.value })}
              />
            </label>
          </div>
          <div className="form-actions">
            <button className="secondary-button" type="button" onClick={() => setShowAddForm(false)}>
              Cancel
            </button>
            <button className="primary-button" disabled={submitting} type="submit">
              {submitting ? 'Processing…' : 'Check & Add / Send Request'}
            </button>
          </div>
        </form>
      )}

      <section className="panel list-panel">
        <div className="list-toolbar">
          <div className="search-field">
            <Search size={18} />
            <input
              aria-label="Search students"
              placeholder="Search student name or email…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <select
            aria-label="Filter by link status"
            className="toolbar-select"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
          >
            <option value="ALL">All link statuses</option>
            <option value="APPROVED">Approved</option>
            <option value="PENDING">Pending approval</option>
            <option value="REJECTED">Rejected</option>
            <option value="REVOKED">Revoked</option>
          </select>
          <span className="result-count">{filtered.length} records</span>
        </div>

        {filtered.length ? (
          <div className="table-scroll">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Student</th>
                  <th>Email</th>
                  <th>Link status</th>
                  <th>Pending docs</th>
                  <th>Applications</th>
                  <th>Latest stage</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((link) => {
                  const isApproved = link.status === 'APPROVED'
                  return (
                    <tr key={link.id}>
                      <td>
                        {isApproved ? (
                          <Link className="student-cell" to={`/students/${link.student}`}>
                            <span className="record-avatar">{link.student_name?.slice(0, 1) || 'S'}</span>
                            <span>
                              <strong>{link.student_name || `Student #${link.student}`}</strong>
                              <small>Student #{link.student}</small>
                            </span>
                          </Link>
                        ) : (
                          <span className="student-cell">
                            <span className="record-avatar">{link.student_name?.slice(0, 1) || 'S'}</span>
                            <span>
                              <strong>{link.student_name || `Student #${link.student}`}</strong>
                              <small>Student #{link.student}</small>
                            </span>
                          </span>
                        )}
                      </td>
                      <td>{link.student_email || '—'}</td>
                      <td><StatusBadge status={link.status?.toLowerCase()} /></td>
                      <td>{isApproved ? link.pending_documents_count ?? 0 : '—'}</td>
                      <td>{isApproved ? link.applications_count ?? 0 : '—'}</td>
                      <td>
                        {isApproved && link.latest_application_status
                          ? <StatusBadge status={link.latest_application_status} />
                          : '—'}
                      </td>
                      <td>
                        {isApproved ? (
                          <div className="table-actions">
                            <Link className="icon-link" title="View profile" to={`/students/${link.student}`}>
                              <ArrowUpRight size={17} />
                            </Link>
                          </div>
                        ) : (
                          <span style={{ fontSize: '12px', color: '#64748b' }}>Awaiting consent</span>
                        )}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <EmptyState
            title={links.length ? 'No matching students' : 'No students linked yet'}
            description="Click Add or Link Student above to onboard a new student or request access to an existing profile."
          />
        )}
      </section>
    </div>
  )
}
