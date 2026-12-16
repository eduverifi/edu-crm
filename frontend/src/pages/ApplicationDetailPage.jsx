import { useCallback, useEffect, useState } from 'react'
import {
  ArrowLeft,
  ArrowUpRight,
  CheckCircle2,
  Circle,
  Clock3,
  Download,
  Edit3,
  FileText,
  Paperclip,
  Trash2,
  UserCheck,
} from 'lucide-react'
import { Link, useNavigate, useParams } from 'react-router-dom'

import { EmptyState, ErrorState, LoadingState } from '../components/Feedback'
import StatusBadge from '../components/StatusBadge'
import { useAuth } from '../context/useAuth'
import {
  confirmSubmitApplication,
  deleteApplication,
  getApplication,
  getApplicationHistory,
  getApplicationStudentDossier,
  updateApplicationStatus,
} from '../services/applicationService'
import {
  attachDocumentToApplication,
  getDocumentDownloadUrl,
  getDocuments,
} from '../services/documentService'

const STATUS_LABELS = {
  ready: 'Ready for submission',
  submitted: 'Submitted',
  under_review: 'Under review',
  more_info: 'More information required',
  accepted: 'Accepted',
  rejected: 'Rejected',
}

function getAllowedNextStatuses(role, currentStatus) {
  if (role === 'STUDENT' || role === 'AGENT') {
    if (currentStatus === 'draft') return ['ready', 'submitted']
    if (currentStatus === 'ready' || currentStatus === 'more_info') return ['submitted']
    return []
  }
  if (role === 'UNIVERSITY') {
    if (currentStatus === 'submitted') return ['under_review']
    if (currentStatus === 'under_review') return ['more_info', 'accepted', 'rejected']
    return []
  }
  return []
}

export default function ApplicationDetailPage() {
  const [busyDocId, setBusyDocId] = useState(null)
  const [successMessage, setSuccessMessage] = useState('')
  const { id } = useParams()
  const { role } = useAuth()
  const navigate = useNavigate()
  const [application, setApplication] = useState(null)
  const [history, setHistory] = useState([])
  const [dossier, setDossier] = useState(null)
  const [attachedDocs, setAttachedDocs] = useState([])
  const [studentDocs, setStudentDocs] = useState([])
  const [selectedDocId, setSelectedDocId] = useState('')
  const [attaching, setAttaching] = useState(false)
  const [deletingDraft, setDeletingDraft] = useState(false)
  const [confirmingSubmit, setConfirmingSubmit] = useState(false)

  const [newStatus, setNewStatus] = useState('')
  const [remarks, setRemarks] = useState('')
  const [saving, setSaving] = useState(false)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const load = useCallback(async ({ silent = false } = {}) => {
    if (!silent) setLoading(true)
    setError('')
    try {
      const [detail, statusHistory, docsForApp, studentDossier] = await Promise.all([
        getApplication(id),
        getApplicationHistory(id),
        getDocuments({ application: id }),
        getApplicationStudentDossier(id),
      ])
      setApplication(detail)
      setHistory(statusHistory)
      setAttachedDocs(docsForApp)
      setDossier(studentDossier)
      setStudentDocs(studentDossier?.documents || [])
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      if (!silent) setLoading(false)
    }
  }, [id])

  useEffect(() => {
    load()
  }, [load])

  async function updateStatus(event) {
    event.preventDefault()
    if (!newStatus) return
    const needsRemarks = newStatus === 'more_info' || newStatus === 'rejected'
    if (needsRemarks && remarks.trim().length < 5) {
      setError('Please enter a justification (at least 5 characters) for this decision.')
      return
    }
    setSaving(true)
    setError('')
    setSuccessMessage('')
    try {
      const updated = await updateApplicationStatus(id, { new_status: newStatus, remarks })
      setNewStatus('')
      setRemarks('')
      setSuccessMessage(
        updated?.awaiting_student_confirmation && role === 'AGENT'
          ? 'Submission requested — awaiting the student’s one-tap confirmation.'
          : 'Application status updated.',
      )
      await load({ silent: true })
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setSaving(false)
    }
  }

  async function handleConfirmSubmitOneTap() {
    setConfirmingSubmit(true)
    setError('')
    setSuccessMessage('')
    try {
      await confirmSubmitApplication(id, 'Confirmed and submitted by student.')
      setSuccessMessage('Application confirmed and submitted to the university.')
      await load({ silent: true })
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setConfirmingSubmit(false)
    }
  }

  async function handleDeleteDraft() {
    if (!window.confirm('Delete this draft application? This frees the course & intake slot.')) return
    setDeletingDraft(true)
    setError('')
    try {
      await deleteApplication(id)
      navigate('/applications', { replace: true })
    } catch (requestError) {
      setError(requestError.message)
      setDeletingDraft(false)
    }
  }

  async function handleAttachDocument(event) {
    event.preventDefault()
    if (!selectedDocId) return
    setAttaching(true)
    setError('')
    setSuccessMessage('')
    try {
      await attachDocumentToApplication(selectedDocId, id)
      setSelectedDocId('')
      setSuccessMessage('Document attached to application.')
      await load({ silent: true })
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setAttaching(false)
    }
  }

  async function handleDetachDocument(docId) {
    setBusyDocId(docId)
    setError('')
    setSuccessMessage('')
    try {
      await attachDocumentToApplication(docId, null)
      setSuccessMessage('Document detached from application.')
      await load({ silent: true })
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setBusyDocId(null)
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

  const isDecided = ['accepted', 'rejected'].includes(application.application_status)
  const isEditableStatus = ['draft', 'ready', 'more_info'].includes(application.application_status)
  const canApplicantEdit = (role === 'STUDENT' || role === 'AGENT') && isEditableStatus
  const canDeleteDraft = (role === 'STUDENT' || role === 'AGENT') && application.application_status === 'draft'
  const statusOptions = getAllowedNextStatuses(role, application.application_status).map((value) => [
    value,
    STATUS_LABELS[value] || value,
  ])
  const canUpdateStatus = !isDecided && statusOptions.length > 0
  const canManageAttachments = canApplicantEdit

  const unattachedAttachableDocs = studentDocs.filter(
    (doc) =>
      String(doc.application) !== String(application.id) &&
      doc.verification_status !== 'REJECTED',
  )

  const studentProfileUrl =
    role === 'STUDENT' ? '/profile' : application.student ? `/students/${application.student}` : null
  const studentInfo = dossier?.student
  const allDocuments = dossier?.documents || attachedDocs

  const latestDecisionEntry =
    history.find((item) => item.new_status === application.application_status) || history[0] || null
  const showJustificationBanner =
    ['more_info', 'rejected'].includes(application.application_status) &&
    Boolean(latestDecisionEntry?.remarks)

  const stepOrder = ['draft', 'ready', 'submitted', 'under_review', 'decision']
  const currentStepKey =
    application.application_status === 'more_info'
      ? 'under_review'
      : isDecided
        ? 'decision'
        : application.application_status
  const currentStepIndex = Math.max(0, stepOrder.indexOf(currentStepKey))
  const stepperItems = [
    { key: 'draft', label: 'Draft' },
    { key: 'ready', label: 'Ready' },
    { key: 'submitted', label: 'Submitted' },
    {
      key: 'under_review',
      label: application.application_status === 'more_info' ? 'More Info Needed' : 'Under Review',
      isAlert: application.application_status === 'more_info',
    },
    {
      key: 'decision',
      label:
        application.application_status === 'accepted'
          ? 'Accepted'
          : application.application_status === 'rejected'
            ? 'Rejected'
            : 'Decision',
      isAlert: application.application_status === 'rejected',
    },
  ]

  const requiresVerification = Boolean(application.student_has_linked_agency || role === 'AGENT')
  const hasProfileBasics = Boolean(studentInfo?.first_name && (studentInfo?.email_address || studentInfo?.mobile_number))
  const hasAttachedDocs = attachedDocs.length > 0
  const hasNoRejectedDocs = !attachedDocs.some((doc) => doc.verification_status === 'REJECTED')
  const docsVerifiedOk =
    hasAttachedDocs &&
    hasNoRejectedDocs &&
    (!requiresVerification || attachedDocs.every((doc) => doc.verification_status === 'VERIFIED'))
  const readinessItems = [
    { label: 'Profile basics complete', ok: hasProfileBasics },
    { label: 'At least one document attached', ok: hasAttachedDocs },
    {
      label: requiresVerification ? 'Attached documents VERIFIED by agency' : 'No rejected documents attached',
      ok: docsVerifiedOk,
    },
  ]

  const detailRows = [
    ['Student', application.student_name],
    ['University', application.university_name],
    ['Department', application.department_name],
    ['Course', application.course_name],
    ['Intake', application.intake],
    ['Channel', application.channel || 'Direct (Student)'],
    ...(application.submission_method ? [['Submission method', application.submission_method]] : []),
    ...(application.submission_date ? [['Submission date', application.submission_date]] : []),
    ...(application.external_reference ? [['External reference', application.external_reference]] : []),
  ]

  const needsRemarks = newStatus === 'more_info' || newStatus === 'rejected'

  return (
    <div className="page-stack">
      <Link className="back-link" to="/applications"><ArrowLeft size={16} /> Back to applications</Link>
      <section className="page-heading">
        <div>
          <p className="eyebrow">APPLICATION · #{application.id}</p>
          <h1>{application.application_number}</h1>
          <p className="muted-copy">
            {application.student_name || 'Student'} · {application.university_name || 'University'} · {application.channel || 'Direct (Student)'}
          </p>
        </div>
        <div style={{ display: 'flex', gap: '10px', alignItems: 'center', flexWrap: 'wrap' }}>
          <StatusBadge status={application.application_status} />
          {studentProfileUrl && (
            <Link className="secondary-button" to={studentProfileUrl}>
              <UserCheck size={15} /> Student Details <ArrowUpRight size={14} />
            </Link>
          )}
          <a className="secondary-button" href="#student-documents">
            <Paperclip size={15} /> Documents ({allDocuments.length})
          </a>
          {canApplicantEdit && (
            <Link className="secondary-button" to={`/applications/${application.id}/edit`}>
              <Edit3 size={15} /> Edit
            </Link>
          )}
          {canDeleteDraft && (
            <button
              type="button"
              className="secondary-button"
              disabled={deletingDraft}
              onClick={handleDeleteDraft}
            >
              <Trash2 size={15} /> {deletingDraft ? 'Deleting…' : 'Delete Draft'}
            </button>
          )}
          {canApplicantEdit && (
            <Link className="primary-button" to={`/applications/${application.id}/review`}>
              Review & Submit <ArrowUpRight size={15} />
            </Link>
          )}
        </div>
      </section>

      <ol className="app-stepper" aria-label="Application progress">
        {stepperItems.map((stepItem, idx) => {
          const stateClass =
            idx < currentStepIndex
              ? 'done'
              : idx === currentStepIndex
                ? stepItem.isAlert
                  ? 'alert'
                  : application.application_status === 'accepted'
                    ? 'done'
                    : 'current'
                : ''
          return (
            <li key={stepItem.key} className={`app-step${stateClass ? ` ${stateClass}` : ''}`}>
              <span className="app-step-dot">{idx < currentStepIndex ? '✓' : idx + 1}</span>
              <span>{stepItem.label}</span>
            </li>
          )
        })}
      </ol>

      {role === 'UNIVERSITY' && application.possible_duplicate && (
        <div className="justification-callout" role="status">
          <strong>Possible Duplicate Alert</strong>
          <p>
            {(application.duplicate_signals || []).join(' · ') ||
              'Another profile at your university shares matching applicant details.'}
          </p>
        </div>
      )}

      {application.awaiting_student_confirmation && (
        <div className="feedback-card" role="status" style={{ justifyContent: 'space-between', flexWrap: 'wrap', gap: '12px' }}>
          <div>
            <strong>Student confirmation required to submit</strong>
            <p style={{ margin: '4px 0 0' }}>
              {application.submit_requested_by_name
                ? `${application.submit_requested_by_name} requested submission.`
                : 'Your agency prepared this application for submission.'}{' '}
              {role === 'STUDENT'
                ? 'Review the dossier and attached documents, then confirm with one tap to send it to the university.'
                : 'Waiting for the student to tap Confirm & Submit.'}
            </p>
          </div>
          {role === 'STUDENT' && (
            <button
              type="button"
              className="primary-button"
              disabled={confirmingSubmit}
              onClick={handleConfirmSubmitOneTap}
            >
              {confirmingSubmit ? 'Submitting…' : 'Confirm & Submit'}
            </button>
          )}
        </div>
      )}

      {showJustificationBanner && (
        <div
          className={`justification-callout${application.application_status === 'rejected' ? ' rejected' : ''}`}
          role="status"
        >
          <strong>
            {application.application_status === 'rejected'
              ? 'Application Rejected — Reason'
              : 'More Information Requested'}
          </strong>
          <p>{latestDecisionEntry.remarks}</p>
        </div>
      )}

      {error && <div className="inline-error" role="alert">{error}</div>}
      {successMessage && (
        <div className="feedback-card" role="status">
          <span>{successMessage}</span>
        </div>
      )}

      {canApplicantEdit && (
        <section className="panel detail-main">
          <div className="panel-heading">
            <div>
              <h2>Submission Readiness Checklist</h2>
              <p>Complete every requirement below before submitting this application.</p>
            </div>
          </div>
          <div style={{ display: 'flex', gap: '12px', flexWrap: 'wrap' }}>
            {readinessItems.map((item) => (
              <div
                key={item.label}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '6px',
                  padding: '8px 12px',
                  borderRadius: '8px',
                  border: '1px solid #e2e8f0',
                  background: item.ok ? '#f0fdf4' : '#fffbeb',
                  color: item.ok ? '#15803d' : '#b45309',
                  fontSize: '13px',
                  fontWeight: 500,
                }}
              >
                {item.ok ? <CheckCircle2 size={15} /> : <Circle size={15} />}
                <span>{item.label}</span>
              </div>
            ))}
          </div>
        </section>
      )}

      <section className="detail-grid">
        <div style={{ display: 'grid', gap: '16px', alignContent: 'start' }}>
          <article className="panel detail-main">
            <div className="panel-heading"><h2>Application details</h2><FileText size={19} /></div>
            <div className="info-grid">
              {detailRows.map(([label, value]) => (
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

          {studentInfo && (
            <section className="panel detail-main">
              <div className="panel-heading">
                <div>
                  <h2>Applicant Student Dossier</h2>
                  <p>Student profile, identity, English scores, and academic history</p>
                </div>
                {studentProfileUrl && (
                  <Link className="subtle-link" to={studentProfileUrl}>
                    Open full profile <ArrowUpRight size={14} />
                  </Link>
                )}
              </div>
              <div className="info-grid">
                {[
                  ['Full name', [studentInfo.first_name, studentInfo.middle_name, studentInfo.last_name].filter(Boolean).join(' ')],
                  ['Email', studentInfo.email_address],
                  ['Mobile', studentInfo.mobile_number],
                  ['Date of birth', studentInfo.date_of_birth],
                  ['Nationality', studentInfo.nationality],
                  ['Applicant type', studentInfo.applicant_type],
                  ['Citizenship status', studentInfo.citizenship_status],
                  ['Visa type', studentInfo.current_visa_type],
                  ['Identity records', `${dossier.identity_documents?.length || 0} recorded`],
                  ['English tests', dossier.english_tests?.map((t) => `${t.english_test_type} (${t.overall_score || '—'})`).join(', ') || 'None'],
                  ['Education records', dossier.education_records?.map((e) => `${e.qualification_name || e.education_level}`).join(', ') || 'None'],
                  ['Work experience', `${dossier.work_experiences?.length || 0} recorded`],
                ].map(([label, value]) => (
                  <div className="info-item" key={label}>
                    <span>{label}</span>
                    <strong>{value || '—'}</strong>
                  </div>
                ))}
              </div>
            </section>
          )}
        </div>

        <div style={{ display: 'grid', gap: '16px', alignContent: 'start' }}>
          {canUpdateStatus && (
            <form className="panel status-update-form" onSubmit={updateStatus}>
              <div>
                <h2>{role === 'UNIVERSITY' ? 'University Decision' : 'Update status'}</h2>
                <p className="muted-copy">Select the next allowed status below. Every transition is recorded.</p>
              </div>
              <div className="quick-status-pills" role="group" aria-label="Status options">
                {statusOptions.map(([value, label]) => (
                  <button
                    key={value}
                    type="button"
                    disabled={saving}
                    className={`status-pill-btn${newStatus === value ? ' active' : ''}`}
                    onClick={() => setNewStatus(value)}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <div className="status-update-fields">
                <label className="form-field field-wide" htmlFor="status_remarks">
                  <span>
                    {needsRemarks ? 'Justification / Remarks * (min 5 characters)' : 'Remarks (optional)'}
                  </span>
                  <textarea
                    id="status_remarks"
                    rows={3}
                    minLength={needsRemarks ? 5 : undefined}
                    onChange={(event) => setRemarks(event.target.value)}
                    placeholder={
                      needsRemarks
                        ? 'Required explanation (minimum 5 characters) for this decision'
                        : 'Optional note for status history'
                    }
                    required={needsRemarks}
                    value={remarks}
                  />
                </label>
                <button className="primary-button" disabled={!newStatus || saving} type="submit">
                  {saving ? 'Updating…' : 'Save status'}
                </button>
              </div>
            </form>
          )}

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
                        {item.changed_by_name || item.changed_by_email
                          ? ` · ${item.changed_by_name || item.changed_by_email}${item.changed_by_role ? ` (${item.changed_by_role})` : ''}`
                          : ''}
                        {item.changed_by_agency_name ? ` · Agency: ${item.changed_by_agency_name}` : ''}
                      </time>
                    </div>
                  </li>
                ))}
              </ol>
            ) : (
              <p className="section-empty">No status changes have been recorded.</p>
            )}
          </article>
        </div>
      </section>

      <section className="panel detail-main" id="student-documents">
        <div className="panel-heading">
          <div>
            <h2>{role === 'UNIVERSITY' ? 'Attached Documents' : 'Student & Attached Documents'}</h2>
            <p>
              {role === 'UNIVERSITY'
                ? 'Documents attached to this application'
                : 'Files attached to this application and available student documents'}
            </p>
          </div>
          {role !== 'UNIVERSITY' && (
            <Link className="subtle-link" to="/documents">
              Documents page <ArrowUpRight size={14} />
            </Link>
          )}
        </div>

        {allDocuments.length ? (
          <div className="table-scroll">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Document</th>
                  <th>Category</th>
                  <th>Scope</th>
                  <th>Verification</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {allDocuments.map((doc) => {
                  const isAttachedHere = String(doc.application) === String(application.id)
                  return (
                    <tr key={doc.id}>
                      <td>
                        <strong>{doc.document_name}</strong>
                        <div style={{ fontSize: '11px', color: '#78859a' }}>
                          {doc.original_filename || 'File'}
                        </div>
                      </td>
                      <td>{doc.document_category}</td>
                      <td>{isAttachedHere ? 'Attached to application' : 'Student profile doc'}</td>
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
                          {canManageAttachments && isAttachedHere && (
                            <button
                              type="button"
                              className="secondary-button compact-button"
                              disabled={busyDocId === doc.id}
                              onClick={() => handleDetachDocument(doc.id)}
                            >
                              {busyDocId === doc.id ? 'Detaching…' : 'Detach'}
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="section-empty">No documents available for this application yet.</p>
        )}

        {canManageAttachments && (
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
                {unattachedAttachableDocs.length
                  ? 'Choose a non-rejected student document to attach…'
                  : 'No attachable student documents available'}
              </option>
              {unattachedAttachableDocs.map((doc) => (
                <option key={doc.id} value={doc.id}>
                  {doc.document_name} ({doc.document_category} · {doc.verification_status})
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
    </div>
  )
}
