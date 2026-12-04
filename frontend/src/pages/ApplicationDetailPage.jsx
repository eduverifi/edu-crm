import { useCallback, useEffect, useState } from 'react'
import { ArrowLeft, Clock3, FileText } from 'lucide-react'
import { Link, useParams } from 'react-router-dom'

import { useAuth } from '../context/useAuth'
import { ErrorState, EmptyState, LoadingState } from '../components/Feedback'
import StatusBadge from '../components/StatusBadge'
import { getApplicationHistory, getApplications, updateApplicationStatus } from '../services/applicationService'

const statusChoices = [
  ['draft', 'Draft'],
  ['ready', 'Ready for submission'],
  ['submitted', 'Submitted'],
  ['under_review', 'Under review'],
  ['more_info', 'More information required'],
  ['accepted', 'Accepted'],
  ['rejected', 'Rejected'],
]

export default function ApplicationDetailPage() {
  const { id } = useParams()
  const { role } = useAuth()
  const [application, setApplication] = useState(null)
  const [history, setHistory] = useState([])
  const [newStatus, setNewStatus] = useState('')
  const [remarks, setRemarks] = useState('')
  const [saving, setSaving] = useState(false)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const load = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const [applications, statusHistory] = await Promise.all([
        getApplications(),
        getApplicationHistory(id),
      ])
      setApplication(applications.find((item) => String(item.id) === String(id)) || null)
      setHistory(statusHistory)
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setLoading(false)
    }
  }, [id])

  useEffect(() => {
    load()
  }, [load])

  async function updateStatus(event) {
    event.preventDefault()
    if (!newStatus) return
    setSaving(true)
    setError('')
    try {
      await updateApplicationStatus(id, { new_status: newStatus, remarks })
      setNewStatus('')
      setRemarks('')
      await load()
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setSaving(false)
    }
  }

  if (loading) return <LoadingState label="Loading application…" />
  if (error && !application) return <ErrorState message={error} onRetry={load} />
  if (!application) {
    return <EmptyState title="Application not found" description="This record is not available in the API response for your account." action={<Link className="secondary-button" to="/applications">Back to applications</Link>} />
  }

  return (
    <div className="page-stack">
      <Link className="back-link" to="/applications"><ArrowLeft size={16} /> Back to applications</Link>
      <section className="page-heading">
        <div>
          <p className="eyebrow">APPLICATION · #{application.id}</p>
          <h1>{application.application_number}</h1>
          <p className="muted-copy">Application details returned by the current Django API.</p>
        </div>
        <StatusBadge status={application.application_status} />
      </section>

      {error && <div className="inline-error" role="alert">{error}</div>}

      <section className="detail-grid">
        <article className="panel detail-main">
          <div className="panel-heading"><h2>Application details</h2><FileText size={19} /></div>
          <div className="info-grid">
            {[
              ['Student ID', application.student_id],
              ['University ID', application.university_id],
              ['Course ID', application.course_id],
              ['Intake', application.intake],
              ['Submission date', application.submission_date],
              ['External reference', application.external_reference],
            ].map(([label, value]) => (
              <div className="info-item" key={label}><span>{label}</span><strong>{value || '—'}</strong></div>
            ))}
            <div className="info-item full-span"><span>Notes</span><strong>{application.notes || '—'}</strong></div>
          </div>
        </article>
        <article className="panel">
          <div className="panel-heading"><h2>Status history</h2><Clock3 size={19} /></div>
          {history.length ? (
            <ol className="history-list">
              {history.map((item) => (
                <li key={item.id}>
                  <span className="history-dot" />
                  <div>
                    <strong>{item.new_status.replaceAll('_', ' ')}</strong>
                    <p>{item.remarks || 'Status updated'}</p>
                    <time>{new Date(item.changed_at).toLocaleString()}</time>
                  </div>
                </li>
              ))}
            </ol>
          ) : (
            <p className="section-empty">No status changes have been recorded.</p>
          )}
        </article>
      </section>

      {role === 'AGENT' && (
        <form className="panel status-update-form" onSubmit={updateStatus}>
          <div>
            <h2>Update status</h2>
            <p className="muted-copy">The API records a history entry when the status changes.</p>
          </div>
          <div className="status-update-fields">
            <label className="form-field" htmlFor="new_status">
              <span>New status</span>
              <select id="new_status" onChange={(event) => setNewStatus(event.target.value)} value={newStatus}>
                <option value="">Choose status</option>
                {statusChoices.map(([value, label]) => (
                  <option
                    disabled={value === application.application_status}
                    key={value}
                    value={value}
                  >
                    {label}{value === application.application_status ? ' (current)' : ''}
                  </option>
                ))}
              </select>
            </label>
            <label className="form-field" htmlFor="status_remarks">
              <span>Remarks</span>
              <input id="status_remarks" onChange={(event) => setRemarks(event.target.value)} value={remarks} />
            </label>
            <button className="primary-button" disabled={!newStatus || saving} type="submit">{saving ? 'Updating…' : 'Save status'}</button>
          </div>
        </form>
      )}
      <p className="data-note">The current API stores student, university and course IDs only; linked names and course details require backend relations/endpoints.</p>
    </div>
  )
}
