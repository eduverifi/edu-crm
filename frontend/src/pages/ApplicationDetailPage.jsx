import { useCallback, useEffect, useState } from 'react'
import { ArrowLeft, Clock3, Download, Edit3, FileText, Paperclip } from 'lucide-react'
import { Link, useParams } from 'react-router-dom'

import { EmptyState, ErrorState, LoadingState } from '../components/Feedback'
import StatusBadge from '../components/StatusBadge'
import { useAuth } from '../context/useAuth'
import {
  getApplication,
  getApplicationHistory,
  updateApplicationStatus,
} from '../services/applicationService'
import {
  attachDocumentToApplication,
  getDocumentDownloadUrl,
  getDocuments,
} from '../services/documentService'

const agentStatusChoices = [
  ['draft', 'Draft'],
  ['ready', 'Ready for submission'],
  ['submitted', 'Submitted'],
  ['under_review', 'Under review'],
  ['more_info', 'More information required'],
  ['accepted', 'Accepted'],
  ['rejected', 'Rejected'],
]

const universityStatusChoices = [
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
  const [attachedDocs, setAttachedDocs] = useState([])
  const [studentDocs, setStudentDocs] = useState([])
  const [selectedDocId, setSelectedDocId] = useState('')
  const [attaching, setAttaching] = useState(false)

  const [newStatus, setNewStatus] = useState('')
  const [remarks, setRemarks] = useState('')
  const [saving, setSaving] = useState(false)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const load = useCallback(async ({ silent = false } = {}) => {
    if (!silent) setLoading(true)
    setError('')
    try {
      const [detail, statusHistory, docsForApp] = await Promise.all([
        getApplication(id),
        getApplicationHistory(id),
        getDocuments({ application: id }),
      ])
      setApplication(detail)
      setHistory(statusHistory)
      setAttachedDocs(docsForApp)

      if (role === 'AGENT' && detail?.student) {
        setStudentDocs(await getDocuments({ student: detail.student }))
      }
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      if (!silent) setLoading(false)
    }
  }, [id, role])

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
      await load({ silent: true })
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setSaving(false)
    }
  }

  async function handleAttachDocument(event) {
    event.preventDefault()
    if (!selectedDocId) return
    setAttaching(true)
    setError('')
    try {
      await attachDocumentToApplication(selectedDocId, id)
      setSelectedDocId('')
      await load({ silent: true })
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setAttaching(false)
    }
  }

  async function handleDetachDocument(docId) {
    setError('')
    try {
      await attachDocumentToApplication(docId, null)
      await load({ silent: true })
    } catch (requestError) {
      setError(requestError.message)
    }
  }

  if (loading) return <LoadingState label="Loading application…" />
  if (error && !application) return <ErrorState message={error} onRetry={() => load()} />
  if (!application) {
    return (
      <EmptyState
        title="Application not found"
        description="This record is not available for your account."
        action={<Link className="secondary-button" to="/applications">Back to applications</Link>}
      />
    )
  }

  const canUpdateStatus = role === 'AGENT' || role === 'UNIVERSITY'
  const statusOptions = role === 'UNIVERSITY' ? universityStatusChoices : agentStatusChoices
  const unattachedStudentDocs = studentDocs.filter(
    (doc) => String(doc.application) !== String(application.id),
  )

  return (
    <div className="page-stack">
      <Link className="back-link" to="/applications"><ArrowLeft size={16} /> Back to applications</Link>
      <section className="page-heading">
        <div>
          <p className="eyebrow">APPLICATION · #{application.id}</p>
          <h1>{application.application_number}</h1>
          <p className="muted-copy">
            {application.student_name || 'Student'} · {application.university_name || 'University'}
          </p>
        </div>
        <div style={{ display: 'flex', gap: '10px', alignItems: 'center' }}>
          <StatusBadge status={application.application_status} />
          {role === 'AGENT' && (
            <Link className="secondary-button" to={`/applications/${application.id}/edit`}>
              <Edit3 size={15} /> Edit
            </Link>
          )}
        </div>
      </section>

      {error && <div className="inline-error" role="alert">{error}</div>}

      <section className="detail-grid">
        <article className="panel detail-main">
          <div className="panel-heading"><h2>Application details</h2><FileText size={19} /></div>
          <div className="info-grid">
            {[
              ['Student', application.student_name],
              ['University', application.university_name],
              ['Department', application.department_name],
              ['Course', application.course_name],
              ['Intake', application.intake],
              ['Submission method', application.submission_method],
              ['Submission date', application.submission_date],
              ['External reference', application.external_reference],
            ].map(([label, value]) => (
              <div className="info-item" key={label}>
                <span>{label}</span>
                <strong>{value || '—'}</strong>
              </div>
            ))}
            <div className="info-item full-span">
              <span>Notes</span>
              <strong>{application.notes || '—'}</strong>
            </div>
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
                    <time>
                      {new Date(item.changed_at).toLocaleString()}
                      {item.changed_by_email ? ` · ${item.changed_by_email}` : ''}
                    </time>
                  </div>
                </li>
              ))}
            </ol>
          ) : (
            <p className="section-empty">No status changes have been recorded.</p>
          )}
        </article>
      </section>

      <section className="panel detail-main">
        <div className="panel-heading">
          <div>
            <h2>Attached Documents</h2>
            <p>Supporting files linked to this application</p>
          </div>
          <Paperclip size={18} />
        </div>

        {attachedDocs.length ? (
          <div className="table-scroll">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Document</th>
                  <th>Category</th>
                  <th>Verification</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {attachedDocs.map((doc) => (
                  <tr key={doc.id}>
                    <td>
                      <strong>{doc.document_name}</strong>
                      <div style={{ fontSize: '11px', color: '#78859a' }}>
                        {doc.original_filename || 'File'}
                      </div>
                    </td>
                    <td>{doc.document_category}</td>
                    <td><StatusBadge status={doc.verification_status?.toLowerCase()} /></td>
                    <td>
                      <div className="table-actions" style={{ gap: '8px' }}>
                        <a
                          className="secondary-button compact-button"
                          href={getDocumentDownloadUrl(doc.id)}
                          rel="noopener noreferrer"
                          target="_blank"
                        >
                          <Download size={14} /> Download
                        </a>
                        {role === 'AGENT' && (
                          <button
                            type="button"
                            className="secondary-button compact-button"
                            onClick={() => handleDetachDocument(doc.id)}
                          >
                            Detach
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="section-empty">No documents attached to this application yet.</p>
        )}

        {role === 'AGENT' && (
          <form
            onSubmit={handleAttachDocument}
            style={{
              display: 'flex',
              gap: '10px',
              alignItems: 'center',
              flexWrap: 'wrap',
              marginTop: '16px',
              paddingTop: '14px',
              borderTop: '1px solid #edf0f5',
            }}
          >
            <select
              className="toolbar-select"
              style={{ flex: '1 1 260px' }}
              value={selectedDocId}
              onChange={(e) => setSelectedDocId(e.target.value)}
            >
              <option value="">
                {unattachedStudentDocs.length
                  ? 'Choose an uploaded student document to attach…'
                  : 'No unattached student documents available'}
              </option>
              {unattachedStudentDocs.map((doc) => (
                <option key={doc.id} value={doc.id}>
                  {doc.document_name} ({doc.document_category})
                </option>
              ))}
            </select>
            <button
              className="primary-button"
              disabled={!selectedDocId || attaching}
              type="submit"
            >
              {attaching ? 'Attaching…' : 'Attach Document'}
            </button>
            <Link className="secondary-button" to="/documents">
              Manage Documents
            </Link>
          </form>
        )}
      </section>

      {canUpdateStatus && (
        <form className="panel status-update-form" onSubmit={updateStatus}>
          <div>
            <h2>Update status</h2>
            <p className="muted-copy">Changes are recorded in the status history timeline.</p>
          </div>
          <div className="status-update-fields">
            <label className="form-field" htmlFor="new_status">
              <span>New status</span>
              <select
                id="new_status"
                onChange={(event) => setNewStatus(event.target.value)}
                value={newStatus}
              >
                <option value="">Choose status</option>
                {statusOptions.map(([value, label]) => (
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
              <input
                id="status_remarks"
                onChange={(event) => setRemarks(event.target.value)}
                value={remarks}
              />
            </label>
            <button className="primary-button" disabled={!newStatus || saving} type="submit">
              {saving ? 'Updating…' : 'Save status'}
            </button>
          </div>
        </form>
      )}
    </div>
  )
}
