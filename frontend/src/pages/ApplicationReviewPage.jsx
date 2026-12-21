import { useCallback, useEffect, useState } from 'react'
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Download,
  Edit3,
  FileText,
  Send,
} from 'lucide-react'
import { Link, useNavigate, useParams } from 'react-router-dom'

import { EmptyState, ErrorState, LoadingState } from '../components/Feedback'
import StatusBadge from '../components/StatusBadge'
import { useAuth } from '../context/useAuth'
import {
  confirmSubmitApplication,
  getApplication,
  getApplicationStudentDossier,
  updateApplicationStatus,
} from '../services/applicationService'
import { getDocumentDownloadUrl } from '../services/documentService'
import { getAgencyLinks } from '../services/studentService'
import { useSyncedError } from '../utils/alertBus'

export default function ApplicationReviewPage() {
  const { id } = useParams()
  const { role } = useAuth()
  const navigate = useNavigate()

  const [application, setApplication] = useState(null)
  const [dossier, setDossier] = useState(null)
  const [agencyCanSubmitDirect, setAgencyCanSubmitDirect] = useState(false)
  const [confirmed, setConfirmed] = useState(false)
  const [remarks, setRemarks] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useSyncedError(error, { title: 'Submission review error' })

  const load = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const [detail, studentDossier, links] = await Promise.all([
        getApplication(id),
        getApplicationStudentDossier(id),
        role === 'AGENT' ? getAgencyLinks().catch(() => []) : Promise.resolve([]),
      ])
      setApplication(detail)
      setDossier(studentDossier)
      if (role === 'AGENT' && detail?.student) {
        const activeLink = links.find(
          (l) => String(l.student) === String(detail.student) && l.status === 'APPROVED',
        )
        setAgencyCanSubmitDirect(Boolean(activeLink?.allow_submit_on_behalf))
      }
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setLoading(false)
    }
  }, [id, role])

  useEffect(() => {
    load()
  }, [load])

  async function handleConfirmSubmit(event) {
    event.preventDefault()
    if (!confirmed) {
      setError('Please confirm that all application details and documents are accurate.')
      return
    }
    setSubmitting(true)
    setError('')
    try {
      const trimmedRemarks = remarks.trim() || 'Reviewed and submitted.'
      if (role === 'STUDENT' && application?.awaiting_student_confirmation) {
        await confirmSubmitApplication(id, trimmedRemarks)
      } else {
        await updateApplicationStatus(id, {
          new_status: 'submitted',
          remarks: trimmedRemarks,
        })
      }
      navigate(`/applications/${id}`, { replace: true })
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setSubmitting(false)
    }
  }

  if (loading) return <LoadingState label="Loading application review…" />
  if (error && !application) return <ErrorState message={error} onRetry={load} />
  if (!application) {
    return (
      <EmptyState
        title="Application not found"
        description="This application is not available for review."
        action={<Link className="secondary-button" to="/applications">Back to applications</Link>}
      />
    )
  }

  const canSubmit =
    (role === 'STUDENT' || role === 'AGENT') &&
    ['draft', 'ready', 'more_info'].includes(application.application_status)

  const studentInfo = dossier?.student
  const allDocs = dossier?.documents || []
  const attachedDocs = allDocs.filter((doc) => String(doc.application) === String(application.id))
  const hasRejected = attachedDocs.some((doc) => doc.verification_status === 'REJECTED')
  const hasUnverified = attachedDocs.some((doc) => doc.verification_status !== 'VERIFIED')
  const requiresAgencyVerification = Boolean(application.student_has_linked_agency || role === 'AGENT')
  const docRequirements = application.document_requirements || {}
  const missingIdentity = !docRequirements.identity?.attached
  const missingEducation = !docRequirements.education?.attached
  const docsReadyForSubmit =
    attachedDocs.length > 0 &&
    !hasRejected &&
    !missingIdentity &&
    !missingEducation &&
    (!requiresAgencyVerification || !hasUnverified)

  const blockReason =
    attachedDocs.length === 0
      ? 'Attach at least one Identity Document and matching Education Document on the Application Details page before submitting.'
      : missingIdentity
        ? 'Attach at least one Identity Document to this application before submitting.'
        : missingEducation
          ? `Attach a ${docRequirements.education?.required_label || 'course-matched'} Education document for this ${application.course_qualification_level || 'selected'} course before submitting.`
          : hasRejected
            ? 'Remove or replace REJECTED attached documents before submitting.'
            : requiresAgencyVerification && hasUnverified
              ? 'Because a linked agency is attached, all attached documents must be VERIFIED before submitting.'
              : ''

  return (
    <div className="page-stack">
      <Link className="back-link" to={`/applications/${id}`}>
        <ArrowLeft size={16} /> Back to application details
      </Link>

      <section className="page-heading">
        <div>
          <p className="eyebrow">PRE-SUBMISSION REVIEW · #{application.id}</p>
          <h1>Review {application.application_number}</h1>
          <p className="muted-copy">
            Verify all student, course, and document details before sending to{' '}
            {application.university_name || 'the university'}.
          </p>
        </div>
        <div style={{ display: 'flex', gap: '10px', alignItems: 'center', flexWrap: 'wrap' }}>
          <StatusBadge status={application.application_status} />
          {canSubmit && (
            <Link className="secondary-button" to={`/applications/${id}/edit`}>
              <Edit3 size={15} /> Edit Application
            </Link>
          )}
        </div>
      </section>

      {error && <div className="inline-error" role="alert">{error}</div>}

      {!canSubmit && (
        <div className="feedback-card" role="status">
          <CheckCircle2 size={20} />
          <div>
            <strong>Already submitted</strong>
            <p>
              This application currently has status <strong>{application.application_status}</strong> and
              cannot be re-submitted from this review page.
            </p>
          </div>
        </div>
      )}

      {canSubmit && blockReason && (
        <div className="feedback-card feedback-error" role="alert">
          <AlertCircle size={20} />
          <div>
            <strong>Submission blocked until requirements are met</strong>
            <p>{blockReason}</p>
          </div>
        </div>
      )}

      {canSubmit && !blockReason && !requiresAgencyVerification && hasUnverified && (
        <div className="feedback-card" role="status">
          <AlertCircle size={20} />
          <div>
            <strong>Direct student submission</strong>
            <p>
              You have no linked agency, so your uploaded documents will remain PENDING and be reviewed directly by the university.
            </p>
          </div>
        </div>
      )}

      <section className="panel detail-main">
        <div className="panel-heading">
          <h2>1. Application Summary</h2>
          <FileText size={18} />
        </div>
        <div className="info-grid">
          {[
            ['Application ID', application.application_number],
            ['University', application.university_name],
            ['Department', application.department_name],
            ['Course', application.course_name],
            ['Intake', application.intake],
            ['Channel', application.channel || 'Direct (Student)'],
            ['Submission method', application.submission_method],
            ['External reference', application.external_reference],
            ['Notes', application.notes],
          ].map(([label, value]) => (
            <div className="info-item" key={label}>
              <span>{label}</span>
              <strong>{value || '—'}</strong>
            </div>
          ))}
        </div>
      </section>

      {studentInfo && (
        <section className="panel detail-main">
          <div className="panel-heading">
            <h2>2. Applicant Profile Summary</h2>
            <span className="result-count">Student #{studentInfo.id}</span>
          </div>
          <div className="info-grid">
            {[
              ['Full name', [studentInfo.first_name, studentInfo.middle_name, studentInfo.last_name].filter(Boolean).join(' ')],
              ['Email', studentInfo.email_address],
              ['Mobile', studentInfo.mobile_number],
              ['Date of birth', studentInfo.date_of_birth],
              ['Country', studentInfo.country_of_birth || studentInfo.country_of_citizenship || studentInfo.nationality],
              ['Applicant type', studentInfo.applicant_type],
              ['Identity records', `${dossier.identity_documents?.length || 0} recorded`],
              ['English tests', dossier.english_tests?.map((t) => `${t.english_test_type} (${t.overall_score || '—'})`).join(', ') || 'None'],
              ['Education history', dossier.education_records?.map((e) => e.qualification_name || e.education_level).join(', ') || 'None'],
            ].map(([label, value]) => (
              <div className="info-item" key={label}>
                <span>{label}</span>
                <strong>{value || '—'}</strong>
              </div>
            ))}
          </div>
        </section>
      )}

      <section className="panel detail-main">
        <div className="panel-heading">
          <div>
            <h2>3. Attached Documents Checklist</h2>
            <p>{attachedDocs.length} document(s) linked directly to this application</p>
          </div>
          <Link className="secondary-button compact-button" to={`/applications/${id}`}>
            Manage Attachments
          </Link>
        </div>

        {attachedDocs.length ? (
          <div className="table-scroll">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Document</th>
                  <th>Category</th>
                  <th>Verification</th>
                  <th>Download</th>
                </tr>
              </thead>
              <tbody>
                {attachedDocs.map((doc) => (
                  <tr key={doc.id}>
                    <td>
                      <strong>{doc.document_name}</strong>
                      <div style={{ fontSize: '11px', color: '#78859a' }}>
                        {doc.original_filename || 'Stored file'}
                      </div>
                    </td>
                    <td>{doc.document_category}</td>
                    <td><StatusBadge status={doc.verification_status?.toLowerCase()} /></td>
                    <td>
                      <a
                        className="secondary-button compact-button"
                        href={getDocumentDownloadUrl(doc.id)}
                        rel="noopener noreferrer"
                        target="_blank"
                      >
                        <Download size={14} /> Download
                      </a>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="section-empty">No documents attached yet.</p>
        )}
      </section>

      {canSubmit && (
        <form className="panel student-form" onSubmit={handleConfirmSubmit}>
          <div className="panel-heading">
            <h2>4. Confirm & Submit</h2>
          </div>

          <label className="form-field field-wide" htmlFor="review-remarks">
            <span>Submission remarks (optional)</span>
            <input
              id="review-remarks"
              placeholder="e.g. All required transcripts and passport attached"
              value={remarks}
              onChange={(event) => setRemarks(event.target.value)}
            />
          </label>

          <label className="checkbox-field" htmlFor="confirm-review" style={{ marginTop: '14px' }}>
            <input
              id="confirm-review"
              type="checkbox"
              checked={confirmed}
              onChange={(event) => setConfirmed(event.target.checked)}
            />
            <span>I confirm that all application details and attached documents are accurate and ready for university review.</span>
          </label>

          <div className="form-actions">
            <Link className="secondary-button" to={`/applications/${id}`}>
              Back to details
            </Link>
            <button
              className="primary-button"
              disabled={!confirmed || submitting || !docsReadyForSubmit}
              title={blockReason || undefined}
              type="submit"
            >
              <Send size={16} />{' '}
              {submitting
                ? 'Submitting…'
                : role === 'AGENT' && !agencyCanSubmitDirect
                  ? 'Request Student Confirmation'
                  : 'Confirm & Submit Application'}
            </button>
          </div>
          {blockReason && (
            <p className="muted-copy" style={{ marginTop: '10px', color: '#b91c1c' }}>
              {blockReason}
            </p>
          )}
        </form>
      )}
    </div>
  )
}
