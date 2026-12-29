import { useCallback, useEffect, useState } from 'react'
import {
  ArrowLeft,
  ArrowUpRight,
  CheckCircle2,
  Circle,
  Download,
  Edit3,
  Eye,
  FileText,
  GraduationCap,
  Paperclip,
  Plus,
  Trash2,
  Upload,
  UserCheck,
} from 'lucide-react'
import { Link, useNavigate, useParams } from 'react-router-dom'

import DocumentDetailFieldsGrid from '../components/DocumentDetailFieldsGrid'
import DocumentPreviewModal from '../components/DocumentPreviewModal'
import { EmptyState, ErrorState, LoadingState, SuccessBanner } from '../components/Feedback'
import ImportFromApiButton from '../components/ImportFromApiButton'
import StatusBadge from '../components/StatusBadge'
import {
  categoryLabel,
  EDUCATION_LEVEL_LABELS,
  validateDocumentDetailsAndFile,
} from '../constants/documentFields'
import { useAuth } from '../context/useAuth'
import {
  confirmSubmitApplication,
  deleteApplication,
  getApplication,
  getApplicationHistory,
  getApplicationStudentDossier,
  importApplicationFromApi,
  updateApplicationStatus,
} from '../services/applicationService'
import {
  attachDocumentToApplication,
  getDocumentDownloadUrl,
  getDocuments,
  uploadDocumentWithDetails,
} from '../services/documentService'
import { useSyncedError } from '../utils/alertBus'

const STATUS_LABELS = {
  ready: 'Ready for submission',
  submitted: 'Submitted',
  under_review: 'Under review',
  more_info: 'More information required',
  waitlisted: 'Waitlisted',
  accepted: 'Accepted',
  rejected: 'Rejected',
}

function getAllowedNextStatuses(role, currentStatus) {
  if (role === 'AGENT') {
    if (currentStatus === 'draft') return ['ready', 'submitted']
    if (currentStatus === 'ready' || currentStatus === 'more_info') return ['submitted']
    return []
  }
  if (role === 'UNIVERSITY') {
    if (currentStatus === 'submitted') return ['under_review']
    if (currentStatus === 'under_review') return ['more_info', 'waitlisted', 'accepted', 'rejected']
    if (currentStatus === 'waitlisted') return ['more_info', 'accepted', 'rejected']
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
  const [showQuickUpload, setShowQuickUpload] = useState(false)
  const [uploadCategory, setUploadCategory] = useState('EDUCATION')
  const [uploadDetails, setUploadDetails] = useState({})
  const [uploadDocName, setUploadDocName] = useState('')
  const [uploadFile, setUploadFile] = useState(null)
  const [uploadingDoc, setUploadingDoc] = useState(false)
  const [previewDoc, setPreviewDoc] = useState(null)
  const [confirmingDeleteDraft, setConfirmingDeleteDraft] = useState(false)
  const [deletingDraft, setDeletingDraft] = useState(false)
  const [confirmingSubmit, setConfirmingSubmit] = useState(false)
  const [importingApi, setImportingApi] = useState(false)

  const [newStatus, setNewStatus] = useState('')
  const [remarks, setRemarks] = useState('')
  const [saving, setSaving] = useState(false)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useSyncedError(error, { title: 'Application action error' })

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
    setDeletingDraft(true)
    setError('')
    try {
      await deleteApplication(id)
      navigate('/applications', { replace: true })
    } catch (requestError) {
      setError(requestError.message)
      setDeletingDraft(false)
      setConfirmingDeleteDraft(false)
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
      await attachDocumentToApplication(docId, {
        application: null,
        detach_application: Number(id),
      })
      setSuccessMessage('Document detached from application.')
      await load({ silent: true })
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setBusyDocId(null)
    }
  }

  function openQuickAddDocument(targetCategory, recommendedEducationLevel = '') {
    setUploadCategory(targetCategory)
    setUploadDetails(
      targetCategory === 'EDUCATION' && recommendedEducationLevel
        ? { education_level: recommendedEducationLevel }
        : {},
    )
    setUploadDocName('')
    setUploadFile(null)
    setError('')
    setSuccessMessage('')
    setShowQuickUpload(true)
  }

  async function handleQuickUploadAndAttach(event) {
    event.preventDefault()
    setError('')
    setSuccessMessage('')
    const validationError = validateDocumentDetailsAndFile({
      category: uploadCategory,
      details: uploadDetails,
      documentName: uploadDocName,
      file: uploadFile,
    })
    if (validationError) {
      setError(validationError)
      return
    }
    if (role !== 'STUDENT') {
      setError('Only students can upload documents.')
      return
    }
    setUploadingDoc(true)
    const formData = new FormData()
    formData.append('application', id)
    formData.append('document_category', uploadCategory)
    formData.append('document_name', uploadDocName.trim())
    formData.append('document_file', uploadFile)
    formData.append('details', JSON.stringify(uploadDetails))

    try {
      await uploadDocumentWithDetails(formData)
      setShowQuickUpload(false)
      setUploadDetails({})
      setUploadDocName('')
      setUploadFile(null)
      setSuccessMessage('Document uploaded and attached to this application.')
      await load({ silent: true })
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setUploadingDoc(false)
    }
  }

  async function handleImportFromApi() {
    setError('')
    setSuccessMessage('')
    setImportingApi(true)
    try {
      const result = await importApplicationFromApi(id, {})
      setSuccessMessage(
        `Imported from external API (HTTP ${result.remote_status}).`,
      )
      await load({ silent: true })
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setImportingApi(false)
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
  const canApplicantEdit = role === 'AGENT' && isEditableStatus
  const canDeleteDraft = role === 'AGENT' && application.application_status === 'draft'
  const statusOptions = getAllowedNextStatuses(role, application.application_status).map((value) => [
    value,
    STATUS_LABELS[value] || value,
  ])
  const canUpdateStatus = !isDecided && statusOptions.length > 0
  const canManageAttachments = (role === 'AGENT' || role === 'STUDENT') && isEditableStatus
  const canUploadDocuments = role === 'STUDENT' && isEditableStatus
  const canImportFromApi = role === 'AGENT' || role === 'UNIVERSITY'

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
    application.application_status === 'more_info' || application.application_status === 'waitlisted'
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
      label:
        application.application_status === 'more_info'
          ? 'More Info Needed'
          : application.application_status === 'waitlisted'
            ? 'Waitlisted'
            : 'Under Review',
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
  const docRequirements = application.document_requirements || {}
  const identityReq = docRequirements.identity || {}
  const educationReq = docRequirements.education || {}
  const acceptedEducationLevels = new Set(educationReq.accepted_levels || [])
  const educationRecords = dossier?.education_records || []

  const hasProfileBasics = Boolean(studentInfo?.first_name && (studentInfo?.email_address || studentInfo?.mobile_number))
  const hasAttachedDocs = attachedDocs.length > 0
  const hasNoRejectedDocs = !attachedDocs.some((doc) => doc.verification_status === 'REJECTED')
  const identityOk = Boolean(identityReq.satisfied)
  const educationOk = Boolean(educationReq.satisfied)
  const docsVerifiedOk =
    hasAttachedDocs &&
    hasNoRejectedDocs &&
    (!requiresVerification || attachedDocs.every((doc) => doc.verification_status === 'VERIFIED'))
  const readinessItems = [
    { label: 'Profile basics complete', ok: hasProfileBasics },
    {
      label: requiresVerification
        ? 'At least 1 verified Identity Document attached'
        : 'At least 1 Identity Document attached',
      ok: identityOk,
    },
    {
      label: `${educationReq.required_label || 'Education'} document attached${requiresVerification ? ' & verified' : ''}`,
      ok: educationOk,
    },
    {
      label: requiresVerification ? 'All attached documents VERIFIED' : 'No rejected documents attached',
      ok: docsVerifiedOk,
    },
  ]

  const detailRows = [
    ['Student', application.student_name],
    ['University', application.university_name],
    ['Department', application.department_name],
    ['Course', application.course_name],
    ['Course level', application.course_qualification_level],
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
      <section className="page-heading app-detail-heading">
        <div className="app-detail-title-block">
          <div className="app-detail-eyebrow-row">
            <p className="eyebrow">APPLICATION · #{application.id}</p>
            <StatusBadge status={application.application_status} />
          </div>
          <h1>{application.application_number}</h1>
          <p className="muted-copy">
            {application.student_name || 'Student'} · {application.university_name || 'University'} · {application.channel || 'Direct (Student)'}
          </p>
        </div>
        <div className="app-detail-actions">
          {studentProfileUrl && (
            <Link className="secondary-button" to={studentProfileUrl}>
              <UserCheck size={14} /> Student Details <ArrowUpRight size={13} />
            </Link>
          )}
          <a className="secondary-button" href="#student-documents">
            <Paperclip size={14} /> Documents ({allDocuments.length})
          </a>
          {canImportFromApi && (
            <ImportFromApiButton
              loading={importingApi}
              onClick={handleImportFromApi}
            />
          )}
          {canApplicantEdit && (
            <Link className="secondary-button" to={`/applications/${application.id}/edit`}>
              <Edit3 size={14} /> Edit
            </Link>
          )}
          {canDeleteDraft && (
            confirmingDeleteDraft ? (
              <div className="inline-confirm-bar">
                <span>Delete draft?</span>
                <button
                  type="button"
                  className="secondary-button compact-button"
                  disabled={deletingDraft}
                  onClick={() => setConfirmingDeleteDraft(false)}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  className="primary-button compact-button"
                  style={{ background: '#dc2626' }}
                  disabled={deletingDraft}
                  onClick={handleDeleteDraft}
                >
                  {deletingDraft ? 'Deleting…' : 'Confirm Delete'}
                </button>
              </div>
            ) : (
              <button
                type="button"
                className="secondary-button app-delete-draft-btn"
                onClick={() => setConfirmingDeleteDraft(true)}
              >
                <Trash2 size={14} /> Delete Draft
              </button>
            )
          )}
          {canApplicantEdit && (
            <Link className="primary-button" to={`/applications/${application.id}/review`}>
              Review & Submit <ArrowUpRight size={14} />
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
      <SuccessBanner message={successMessage} onDismiss={() => setSuccessMessage('')} />

      {(canApplicantEdit || (role === 'STUDENT' && isEditableStatus)) && (
        <section className="panel detail-main">
          <div className="panel-heading">
            <div>
              <h2>Submission Readiness Checklist</h2>
              <p>
                Every application requires at least one verified Identity Document and Education details/documents
                matching{' '}
                <strong>{application.course_qualification_level || 'this course'}</strong>.
              </p>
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

      <section className="detail-grid" style={canUpdateStatus ? undefined : { gridTemplateColumns: '1fr' }}>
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
                  ['Country', studentInfo.country_of_birth || studentInfo.country_of_citizenship || studentInfo.nationality],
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

        {canUpdateStatus && (
          <div style={{ display: 'grid', gap: '16px', alignContent: 'start' }}>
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
                        : 'Optional note'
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
          </div>
        )}
      </section>

      <section className="panel detail-main">
        <div className="panel-heading">
          <div>
            <h2>Course-Matched Education Details</h2>
            <p>
              {application.course_qualification_level
                ? `${application.course_name} (${application.course_qualification_level}) requires ${educationReq.required_label || 'valid Education details'}.`
                : 'Recorded education qualifications for this applicant.'}
            </p>
          </div>
          {canUploadDocuments && (
            <button
              className="secondary-button compact-button"
              type="button"
              onClick={() => openQuickAddDocument('EDUCATION', educationReq.recommended_level || '')}
            >
              <Plus size={14} /> Add &amp; Attach Education Details
            </button>
          )}
        </div>
        {educationRecords.length ? (
          <div className="table-scroll">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Education Level</th>
                  <th>School / Institution</th>
                  <th>Qualification</th>
                  <th>Field of Study</th>
                  <th>Grade / GPA</th>
                  <th>Course Match</th>
                </tr>
              </thead>
              <tbody>
                {educationRecords.map((rec) => {
                  const matchesCourse =
                    !acceptedEducationLevels.size || acceptedEducationLevels.has(rec.education_level)
                  return (
                    <tr key={rec.id}>
                      <td>
                        <strong>{EDUCATION_LEVEL_LABELS[rec.education_level] || rec.education_level}</strong>
                      </td>
                      <td>
                        {rec.institution_name || rec.school_name || '—'}
                        {(rec.institution_country || rec.country_of_study) && (
                          <div style={{ fontSize: '11px', color: '#64748b' }}>
                            {rec.institution_country || rec.country_of_study}
                          </div>
                        )}
                      </td>
                      <td>{rec.qualification_name || '—'}</td>
                      <td>{rec.field_of_study || '—'}</td>
                      <td>{rec.gpa_cgpa_final_grade || rec.grade_percentage_score || '—'}</td>
                      <td>
                        <span className={`status-badge ${matchesCourse ? 'status-verified' : 'status-pending'}`}>
                          {matchesCourse ? 'Matches course' : 'Other level'}
                        </span>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="section-empty">
            {canUploadDocuments
              ? 'No education details recorded yet. Use “Add & Attach Education Details” to add and attach the required qualification document.'
              : 'No education details recorded yet. Ask the student to upload their education details and documents.'}
          </p>
        )}
      </section>

      <section className="panel detail-main" id="student-documents">
        <div className="panel-heading">
          <div>
            <h2>{role === 'UNIVERSITY' ? 'Attached Documents' : 'Student & Attached Documents'}</h2>
            <p>
              {role === 'UNIVERSITY'
                ? 'Documents attached to this application'
                : 'Attach at least 1 Identity Document and matching Education Document for this course.'}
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
                  <th>Category &amp; Level</th>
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
                      <td>
                        <div>{categoryLabel[doc.document_category] || doc.document_category}</div>
                        {doc.education_level && (
                          <div style={{ fontSize: '11px', color: '#475569' }}>
                            <GraduationCap size={12} style={{ verticalAlign: 'middle' }} />{' '}
                            {EDUCATION_LEVEL_LABELS[doc.education_level] || doc.education_level}
                            {doc.education_qualification ? ` · ${doc.education_qualification}` : ''}
                          </div>
                        )}
                      </td>
                      <td>{isAttachedHere ? 'Attached to application' : 'Student profile doc'}</td>
                      <td><StatusBadge status={doc.verification_status?.toLowerCase()} /></td>
                      <td>
                        <div className="table-actions" style={{ gap: '8px', flexWrap: 'wrap' }}>
                          <button
                            type="button"
                            className="secondary-button compact-button"
                            onClick={() => setPreviewDoc(doc)}
                          >
                            <Eye size={14} /> View
                          </button>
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
          <>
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
                    ? 'Choose an existing student document to attach…'
                    : 'No unattached student documents available'}
                </option>
                {unattachedAttachableDocs.map((doc) => (
                  <option key={doc.id} value={doc.id}>
                    {doc.document_name} ({categoryLabel[doc.document_category] || doc.document_category}
                    {doc.education_level ? ` - ${EDUCATION_LEVEL_LABELS[doc.education_level] || doc.education_level}` : ''}
                    {' · '}{doc.verification_status})
                  </option>
                ))}
              </select>
              <button
                className="primary-button"
                disabled={!selectedDocId || attaching}
                type="submit"
              >
                {attaching ? 'Attaching…' : 'Attach Existing Document'}
              </button>
              {canUploadDocuments && (
                <>
                  <button
                    type="button"
                    className="secondary-button"
                    onClick={() => openQuickAddDocument('IDENTITY')}
                  >
                    <Plus size={14} /> Add &amp; Attach Identity
                  </button>
                  <button
                    type="button"
                    className="secondary-button"
                    onClick={() => openQuickAddDocument('EDUCATION', educationReq.recommended_level || '')}
                  >
                    <Plus size={14} /> Add &amp; Attach Education
                  </button>
                </>
              )}
            </form>

            {canUploadDocuments && showQuickUpload && (
              <form
                className="student-form"
                noValidate
                onSubmit={handleQuickUploadAndAttach}
                style={{
                  marginTop: '16px',
                  paddingTop: '16px',
                  borderTop: '1px solid #e2e8f0',
                }}
              >
                <div className="panel-heading">
                  <div>
                    <h3>Upload &amp; Attach {categoryLabel[uploadCategory] || uploadCategory} Document</h3>
                    <p className="muted-copy">
                      Automatically attaches this document and saves its details directly to {application.application_number}.
                    </p>
                  </div>
                </div>
                <div className="form-grid">
                  <label className="form-field" htmlFor="app-upload-category">
                    <span>Category <b>*</b></span>
                    <select
                      id="app-upload-category"
                      value={uploadCategory}
                      onChange={(e) => {
                        const nextCat = e.target.value
                        setUploadCategory(nextCat)
                        setUploadDetails(
                          nextCat === 'EDUCATION' && educationReq.recommended_level
                            ? { education_level: educationReq.recommended_level }
                            : {},
                        )
                      }}
                    >
                      <option value="IDENTITY">Identity</option>
                      <option value="EDUCATION">Education</option>
                      <option value="ENGLISH_TEST">English Test</option>
                      <option value="SUPPORTING">Supporting Documents</option>
                    </select>
                  </label>

                  <DocumentDetailFieldsGrid
                    category={uploadCategory}
                    details={uploadDetails}
                    idPrefix="app-detail"
                    setDetails={setUploadDetails}
                  />

                  <label className="form-field" htmlFor="app-upload-name">
                    <span>Document Name <b>*</b></span>
                    <input
                      id="app-upload-name"
                      required
                      placeholder="e.g. Passport or Undergraduate Transcript"
                      value={uploadDocName}
                      onChange={(e) => setUploadDocName(e.target.value)}
                    />
                  </label>

                  <label className="form-field" htmlFor="app-upload-file">
                    <span>Document File (PDF, JPG, PNG · max 10 MB) <b>*</b></span>
                    <input
                      id="app-upload-file"
                      accept=".pdf,.jpg,.jpeg,.png"
                      required
                      type="file"
                      onChange={(e) => setUploadFile(e.target.files?.[0] || null)}
                    />
                  </label>
                </div>
                <div className="form-actions">
                  <button
                    className="secondary-button"
                    type="button"
                    onClick={() => setShowQuickUpload(false)}
                  >
                    Cancel
                  </button>
                  <button className="primary-button" disabled={uploadingDoc} type="submit">
                    <Upload size={15} /> {uploadingDoc ? 'Uploading & Attaching…' : 'Upload & Attach to Application'}
                  </button>
                </div>
              </form>
            )}
          </>
        )}
      </section>

      <DocumentPreviewModal
        doc={previewDoc}
        categoryName={previewDoc ? (categoryLabel[previewDoc.document_category] || previewDoc.document_category) : ''}
        onClose={() => setPreviewDoc(null)}
      />
    </div>
  )
}
