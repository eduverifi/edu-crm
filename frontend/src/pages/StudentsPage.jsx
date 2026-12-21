import { useCallback, useEffect, useMemo, useState } from 'react'
import { ArrowUpRight, Copy, Search, UserCheck, UserPlus, Users } from 'lucide-react'
import { Link } from 'react-router-dom'

import { EmptyState, ErrorState, LoadingState } from '../components/Feedback'
import StatusBadge from '../components/StatusBadge'
import { useAuth } from '../context/useAuth'
import { getAgencyLinks } from '../services/studentService'

export default function StudentsPage() {
  const { user } = useAuth()
  const [links, setLinks] = useState([])
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState('ALL')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [copiedInvite, setCopiedInvite] = useState(false)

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
            View students linked to your agency, check document readiness, and open approved student profiles.
          </p>
        </div>
        {inviteUrl && (
          <button type="button" className="secondary-button" onClick={copyInviteUrl}>
            <Copy size={16} /> {copiedInvite ? 'Invite Link Copied!' : `Invite Link (${user.agency_invite_code})`}
          </button>
        )}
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
            description="Share your agency invite code so students can connect their profile to your agency."
          />
        )}
      </section>
    </div>
  )
}
