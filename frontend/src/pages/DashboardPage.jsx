import { useCallback, useEffect, useState } from 'react'
import {
  AlertCircle,
  ArrowUpRight,
  Building2,
  Check,
  CheckCircle2,
  Circle,
  Compass,
  Copy,
  FileCheck2,
  FileText,
  Mail,
  MapPin,
  Plus,
  ShieldAlert,
  Users,
  X,
} from 'lucide-react'
import { Link } from 'react-router-dom'

import { EmptyState, ErrorState, LoadingState, SuccessBanner } from '../components/Feedback'
import StatusBadge from '../components/StatusBadge'
import { useAuth } from '../context/useAuth'
import { getApplications } from '../services/applicationService'
import { getDocuments } from '../services/documentService'
import {
  connectAgencyByCode,
  getAgencyLinks,
  getAvailableAgencies,
  getMyProfile,
  getStudents,
  linkAgency,
  respondToAgencyLink,
  updateAgencyLinkConsent,
} from '../services/studentService'

function StatCard({ icon: Icon, label, value, note, to }) {
  const content = (
    <>
      <div className="stat-icon"><Icon size={20} /></div>
      <div className="stat-card-copy">
        <span>{label}</span>
        <strong>{value}</strong>
        <small>{note}</small>
      </div>
      {to && <ArrowUpRight size={16} className="stat-arrow" />}
    </>
  )
  if (to) {
    return (
      <Link className="stat-card stat-card-link" to={to}>
        {content}
      </Link>
    )
  }
  return <article className="stat-card">{content}</article>
}

function getFullName(student) {
  return [student.first_name, student.middle_name, student.last_name]
    .filter(Boolean)
    .join(' ')
}

export default function DashboardPage() {
  const { role, profile, user } = useAuth()
  const [students, setStudents] = useState([])
  const [agencyLinks, setAgencyLinks] = useState([])
  const [availableAgencies, setAvailableAgencies] = useState([])
  const [documents, setDocuments] = useState([])
  const [studentProfile, setStudentProfile] = useState(profile)
  const [applications, setApplications] = useState([])
  const [respondingLinkId, setRespondingLinkId] = useState(null)
  const [togglingConsentId, setTogglingConsentId] = useState(null)
  const [confirmRevokeId, setConfirmRevokeId] = useState(null)
  const [connectingAgencyId, setConnectingAgencyId] = useState(null)
  const [showDirectory, setShowDirectory] = useState(false)
  const [inviteCodeInput, setInviteCodeInput] = useState('')
  const [connectingCode, setConnectingCode] = useState(false)
  const [connectMessage, setConnectMessage] = useState('')
  const [connectError, setConnectError] = useState('')
  const [copiedKey, setCopiedKey] = useState('')
  const [loading, setLoading] = useState(role === 'AGENT' || role === 'STUDENT')
  const [error, setError] = useState('')

  const load = useCallback(async ({ silent = false } = {}) => {
    if (role !== 'AGENT' && role !== 'STUDENT') return
    if (!silent) setLoading(true)
    setError('')
    try {
      if (role === 'AGENT') {
        const [studentList, linkList, docList, appList] = await Promise.all([
          getStudents(),
          getAgencyLinks(),
          getDocuments(),
          getApplications(),
        ])
        setStudents(studentList)
        setAgencyLinks(linkList)
        setDocuments(docList)
        setApplications(appList)
      } else {
        const [profileData, appList, docList, agencyList] = await Promise.all([
          getMyProfile().catch((profileError) => {
            if (profileError.status === 404) return null
            throw profileError
          }),
          getApplications(),
          getDocuments().catch(() => []),
          getAvailableAgencies().catch(() => []),
        ])
        setStudentProfile(profileData)
        setApplications(appList)
        setDocuments(docList)
        setAvailableAgencies(agencyList)
      }
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      if (!silent) setLoading(false)
    }
  }, [role])

  useEffect(() => {
    load()
  }, [load])

  async function handleRespondPendingLink(linkId, action) {
    setRespondingLinkId(linkId)
    setConnectError('')
    setConnectMessage('')
    try {
      await respondToAgencyLink(linkId, action, false)
      setConfirmRevokeId(null)
      setConnectMessage(
        action === 'approve'
          ? 'Agency access approved.'
          : action === 'revoke'
            ? 'Agency access revoked.'
            : 'Agency request declined.',
      )
      await load({ silent: true })
    } catch (requestError) {
      setConnectError(requestError.message)
    } finally {
      setRespondingLinkId(null)
    }
  }

  async function handleToggleConsent(link) {
    setTogglingConsentId(link.id)
    setConnectError('')
    setConnectMessage('')
    try {
      await updateAgencyLinkConsent(link.id, !link.allow_submit_on_behalf)
      setConnectMessage(
        !link.allow_submit_on_behalf
          ? `${link.agency_name || 'Agency'} can now submit applications on your behalf.`
          : 'Your confirmation is now required before applications are submitted.',
      )
      await load({ silent: true })
    } catch (requestError) {
      setConnectError(requestError.message)
    } finally {
      setTogglingConsentId(null)
    }
  }

  async function handleConnectDirectoryAgency(agency) {
    setConnectingAgencyId(agency.id)
    setConnectError('')
    setConnectMessage('')
    try {
      await linkAgency(agency.id, false)
      setShowDirectory(false)
      setConnectMessage(`Connected to ${agency.name}.`)
      await load({ silent: true })
    } catch (requestError) {
      setConnectError(requestError.message)
    } finally {
      setConnectingAgencyId(null)
    }
  }

  async function handleConnectByCode(event) {
    event.preventDefault()
    if (!inviteCodeInput.trim()) return
    setConnectingCode(true)
    setConnectError('')
    setConnectMessage('')
    try {
      const result = await connectAgencyByCode(inviteCodeInput.trim())
      setInviteCodeInput('')
      setConnectMessage(result?.detail || 'Connected to agency.')
      await load({ silent: true })
    } catch (requestError) {
      setConnectError(requestError.message)
    } finally {
      setConnectingCode(false)
    }
  }

  async function handleCopyText(text, key) {
    if (!text) return
    try {
      await navigator.clipboard.writeText(text)
      setCopiedKey(key)
      setTimeout(() => setCopiedKey(''), 2000)
    } catch {
      setCopiedKey('')
    }
  }

  if (loading) return <LoadingState label="Loading your dashboard…" />
  if (error) return <ErrorState message={error} onRetry={() => load()} />

  if (role !== 'AGENT') {
    const studentName = studentProfile ? getFullName(studentProfile) : user?.name || 'Student'
    const checklist = studentProfile?.profile_checklist || {}
    const workflowSteps = [
      {
        step: 'Step 1',
        key: 'personal',
        label: '1. Personal Details',
        description: 'Fill in your personal, contact, and citizenship details.',
        done: Boolean(checklist.profile),
        to: '/profile/edit',
        actionLabel: checklist.profile ? 'Review / Edit' : 'Complete Details',
      },
      {
        step: 'Step 2',
        key: 'identity',
        label: '2. Identity Documents',
        description: 'Upload at least one identity document (such as passport or national ID).',
        done: Boolean(checklist.identity),
        to: '/documents?category=IDENTITY',
        actionLabel: checklist.identity ? 'View Identity Docs' : 'Upload Identity',
      },
      {
        step: 'Step 3',
        key: 'education',
        label: '3. Education Details',
        description: 'Add your academic qualifications and upload certificates or transcripts.',
        done: Boolean(checklist.education || checklist.education_document),
        to: '/documents?category=EDUCATION',
        actionLabel: (checklist.education || checklist.education_document) ? 'View Education Docs' : 'Upload Education',
      },
    ]
    const doneCount = workflowSteps.filter((item) => item.done).length
    const allWorkflowComplete = doneCount === workflowSteps.length
    const allLinks = studentProfile?.linked_agencies || []
    const approvedAgencies = allLinks.filter((link) => link.status === 'APPROVED')
    const pendingRequests = allLinks.filter((link) => link.status === 'PENDING')
    const approvedAgencyIds = new Set(approvedAgencies.map((l) => String(l.agency)))
    const unlinkedAgencies = availableAgencies.filter((a) => !approvedAgencyIds.has(String(a.id)))

    const awaitingConfirmationApps = applications.filter((app) => app.awaiting_student_confirmation)
    const verifiedDocsCount = documents.filter((d) => d.verification_status === 'VERIFIED').length
    const rejectedDocsCount = documents.filter((d) => d.verification_status === 'REJECTED').length

    return (
      <div className="page-stack">
        <section className="welcome-row">
          <div>
            <p className="eyebrow">STUDENT PORTAL</p>
            <h1>Welcome, {studentName}</h1>
            <p className="muted-copy">
              Complete your profile, manage your document vault, control agency consent, and track university admissions.
            </p>
          </div>
          <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
            <Link className="secondary-button" to="/courses">
              <Compass size={16} /> Explore courses
            </Link>
            <Link className="secondary-button" to="/documents">
              My documents
            </Link>
            <Link className="primary-button" to="/applications">
              My applications ({applications.length})
            </Link>
          </div>
        </section>

        <section className="stat-grid" aria-label="Student overview">
          <StatCard
            icon={CheckCircle2}
            label="Profile Readiness"
            value={`${doneCount}/${workflowSteps.length}`}
            note={allWorkflowComplete ? 'Ready for filing' : 'Complete remaining steps'}
            to="/profile"
          />
          <StatCard
            icon={FileCheck2}
            label="Document Vault"
            value={documents.length}
            note={`${verifiedDocsCount} verified${rejectedDocsCount ? ` · ${rejectedDocsCount} rejected` : ''}`}
            to="/documents"
          />
          <StatCard
            icon={FileText}
            label="Applications"
            value={applications.length}
            note={
              awaitingConfirmationApps.length
                ? `${awaitingConfirmationApps.length} awaiting your confirmation`
                : 'Prepared with your agency'
            }
            to="/applications"
          />
          <StatCard
            icon={Building2}
            label="Connected Agencies"
            value={approvedAgencies.length}
            note={`${pendingRequests.length} pending request(s)`}
          />
        </section>

        {awaitingConfirmationApps.length > 0 && (
          <div className="feedback-card" role="status" style={{ borderColor: '#fbbf24', background: '#fffbeb' }}>
            <AlertCircle size={20} color="#b45309" />
            <div style={{ flex: 1 }}>
              <strong>{awaitingConfirmationApps.length} application(s) awaiting your confirmation to submit</strong>
              <div style={{ display: 'grid', gap: '8px', marginTop: '8px' }}>
                {awaitingConfirmationApps.map((app) => (
                  <div
                    key={app.id}
                    style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}
                  >
                    <span>
                      <strong>{app.application_number}</strong> · {app.course_name} ({app.university_name})
                    </span>
                    <Link className="primary-button compact-button" to={`/applications/${app.id}`}>
                      Review &amp; Confirm <ArrowUpRight size={14} />
                    </Link>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {rejectedDocsCount > 0 && (
          <div className="feedback-card feedback-error" role="alert" style={{ justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap' }}>
            <div>
              <strong>{rejectedDocsCount} document(s) require re-upload</strong>
              <p>Your agency flagged a document with review comments. Replace the file so your applications aren’t blocked.</p>
            </div>
            <Link className="secondary-button compact-button" to="/documents">
              Fix Documents
            </Link>
          </div>
        )}

        {pendingRequests.length > 0 && (
          <div className="feedback-card" role="status" style={{ alignItems: 'flex-start' }}>
            <ShieldAlert size={20} color="#176b50" />
            <div style={{ flex: 1 }}>
              <strong>{pendingRequests.length} agency link request(s) waiting for your approval</strong>
              <div style={{ display: 'grid', gap: '8px', marginTop: '8px' }}>
                {pendingRequests.map((link) => (
                  <div
                    key={link.id}
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      gap: '10px',
                      flexWrap: 'wrap',
                    }}
                  >
                    <span>
                      <strong>{link.agency_name || 'Agency'}</strong>
                      {link.agency_email ? ` (${link.agency_email})` : ''} requested access to assist with your applications.
                    </span>
                    <div style={{ display: 'flex', gap: '8px' }}>
                      <button
                        type="button"
                        className="primary-button compact-button"
                        disabled={respondingLinkId === link.id}
                        onClick={() => handleRespondPendingLink(link.id, 'approve')}
                      >
                        <Check size={14} /> Approve
                      </button>
                      <button
                        type="button"
                        className="secondary-button compact-button"
                        disabled={respondingLinkId === link.id}
                        onClick={() => handleRespondPendingLink(link.id, 'reject')}
                      >
                        <X size={14} /> Reject
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {!studentProfile ? (
          <EmptyState
            title="Profile not linked yet"
            description="Your account is signed in, but no Student profile is linked to it."
          />
        ) : (
          <section className="panel detail-main">
            <div className="panel-heading">
              <div>
                <h2>Student Profile &amp; Document Workflow ({doneCount}/{workflowSteps.length})</h2>
                <p>
                  {allWorkflowComplete
                    ? 'All 3 required profile and document steps are complete. Your linked agency can prepare your applications.'
                    : 'Students must complete their Personal Details and upload required Identity & Education documents before applying.'}
                </p>
              </div>
              <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                <Link className="secondary-button compact-button" to="/profile">
                  Academic &amp; Test Records
                </Link>
                <Link className="secondary-button compact-button" to="/profile/edit">
                  Edit profile
                </Link>
              </div>
            </div>
            <div className="workflow-step-grid">
              {workflowSteps.map((item) => (
                <Link
                  key={item.key}
                  to={item.to}
                  className={`workflow-step-card${item.done ? ' is-done' : ''}`}
                >
                  <div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', marginBottom: '6px' }}>
                      <strong style={{ fontSize: '14px', color: item.done ? '#166534' : '#0f172a' }}>
                        {item.label}
                      </strong>
                      {item.done ? (
                        <CheckCircle2 size={18} color="#16a34a" />
                      ) : (
                        <Circle size={18} color="#94a3b8" />
                      )}
                    </div>
                    <p style={{ margin: 0, fontSize: '13px', color: '#475569' }}>
                      {item.description}
                    </p>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '12.5px', fontWeight: 600, color: item.done ? '#166534' : '#176b50' }}>
                    <span>{item.done ? 'Completed' : 'Action required'}</span>
                    <span>{item.actionLabel} →</span>
                  </div>
                </Link>
              ))}
            </div>
          </section>
        )}

        <section className="panel detail-main">
          <div className="panel-heading">
            <div>
              <h2>Agency Details &amp; Consent</h2>
              <p>
                {approvedAgencies.length
                  ? 'Manage which advisory agencies can prepare and submit applications on your behalf.'
                  : 'Connect with a registered agency using their invite code or browse active agencies.'}
              </p>
            </div>
            <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
              {unlinkedAgencies.length > 0 && (
                <button
                  type="button"
                  className="secondary-button compact-button"
                  onClick={() => setShowDirectory((open) => !open)}
                >
                  {showDirectory ? 'Hide Directory' : `Browse Agencies (${unlinkedAgencies.length})`}
                </button>
              )}
              {approvedAgencies.length > 0 && (
                <span className="status-badge status-verified">
                  {approvedAgencies.length} Connected
                </span>
              )}
            </div>
          </div>

          {connectError && <div className="inline-error" role="alert" style={{ marginBottom: '12px' }}>{connectError}</div>}
          <div style={{ marginBottom: connectMessage ? '12px' : 0 }}>
            <SuccessBanner message={connectMessage} onDismiss={() => setConnectMessage('')} />
          </div>

          {approvedAgencies.length > 0 ? (
            <div className="agency-detail-grid">
              {approvedAgencies.map((link) => {
                const location = [link.agency_city, link.agency_country].filter(Boolean).join(', ')
                const linkedDate = link.responded_at || link.created_at
                return (
                  <article className="agency-detail-card" key={link.id}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' }}>
                      <strong style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontSize: '15px' }}>
                        <Building2 size={16} color="#176b50" /> {link.agency_name || 'Linked Agency'}
                      </strong>
                      <StatusBadge status={(link.agency_status || 'ACTIVE').toLowerCase()} />
                    </div>
                    <div style={{ display: 'grid', gap: '5px', fontSize: '13px', color: '#475569' }}>
                      {link.agency_email && (
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                          <Mail size={14} /> {link.agency_email}
                        </span>
                      )}
                      {location && (
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                          <MapPin size={14} /> {location}
                        </span>
                      )}
                      {linkedDate && (
                        <span>
                          Connected on:{' '}
                          {new Date(linkedDate).toLocaleDateString('en-US', {
                            day: '2-digit',
                            month: 'short',
                            year: 'numeric',
                          })}
                        </span>
                      )}
                    </div>

                    <div className="consent-toggle-row">
                      <span>
                        <strong>Direct submission consent</strong>
                        <span style={{ display: 'block', fontSize: '11.5px', color: '#64748b' }}>
                          {link.allow_submit_on_behalf
                            ? 'Agency can submit without waiting for confirmation'
                            : 'Your one-tap confirmation is required before submit'}
                        </span>
                      </span>
                      <button
                        type="button"
                        className={link.allow_submit_on_behalf ? 'primary-button compact-button' : 'secondary-button compact-button'}
                        disabled={togglingConsentId === link.id}
                        onClick={() => handleToggleConsent(link)}
                      >
                        {togglingConsentId === link.id
                          ? 'Updating…'
                          : link.allow_submit_on_behalf
                            ? 'Enabled'
                            : 'Enable'}
                      </button>
                    </div>

                    <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                      {confirmRevokeId === link.id ? (
                        <div className="inline-confirm-bar">
                          <span>Revoke agency access?</span>
                          <button
                            type="button"
                            className="secondary-button compact-button"
                            onClick={() => setConfirmRevokeId(null)}
                          >
                            Cancel
                          </button>
                          <button
                            type="button"
                            className="primary-button compact-button"
                            style={{ background: '#dc2626' }}
                            disabled={respondingLinkId === link.id}
                            onClick={() => handleRespondPendingLink(link.id, 'revoke')}
                          >
                            Confirm Revoke
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          className="secondary-button compact-button"
                          onClick={() => setConfirmRevokeId(link.id)}
                        >
                          Revoke Access
                        </button>
                      )}
                    </div>
                  </article>
                )
              })}
            </div>
          ) : (
            <p className="muted-copy" style={{ marginBottom: '12px' }}>
              No agency linked yet. Enter your agency invite code below, browse registered agencies, or approve a pending request above.
            </p>
          )}

          {showDirectory && unlinkedAgencies.length > 0 && (
            <div className="agency-directory-grid" style={{ marginBottom: '14px' }}>
              {unlinkedAgencies.map((agency) => (
                <div className="agency-directory-card" key={agency.id}>
                  <div>
                    <strong style={{ fontSize: '14px', color: '#0f172a' }}>{agency.name}</strong>
                    <div style={{ fontSize: '12px', color: '#64748b', marginTop: '4px' }}>
                      {[agency.city, agency.country].filter(Boolean).join(', ') || 'Registered Agency'}
                      {agency.contact_email ? ` · ${agency.contact_email}` : ''}
                    </div>
                  </div>
                  <button
                    type="button"
                    className="primary-button compact-button"
                    disabled={connectingAgencyId === agency.id}
                    onClick={() => handleConnectDirectoryAgency(agency)}
                  >
                    {connectingAgencyId === agency.id ? 'Connecting…' : 'Connect Agency'}
                  </button>
                </div>
              ))}
            </div>
          )}

          <form
            onSubmit={handleConnectByCode}
            style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', alignItems: 'center' }}
          >
            <input
              aria-label="Agency invite code"
              className="toolbar-select"
              style={{ flex: '1 1 240px', maxWidth: '340px' }}
              placeholder="Enter agency invite code (e.g. AGY7K4M2)"
              value={inviteCodeInput}
              onChange={(event) => setInviteCodeInput(event.target.value.toUpperCase())}
            />
            <button
              className="primary-button"
              disabled={!inviteCodeInput.trim() || connectingCode}
              type="submit"
            >
              {connectingCode ? 'Connecting…' : 'Connect by Invite Code'}
            </button>
          </form>
        </section>

        {applications.length > 0 && (
          <section className="panel dashboard-table-panel">
            <div className="panel-heading">
              <div>
                <h2>Recent Applications</h2>
                <p>Latest status updates on your university applications.</p>
              </div>
              <Link className="subtle-link" to="/applications">
                View all <ArrowUpRight size={14} />
              </Link>
            </div>
            <div className="table-scroll">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Application</th>
                    <th>University</th>
                    <th>Course</th>
                    <th>Intake</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {applications.slice(0, 5).map((app) => (
                    <tr key={app.id}>
                      <td>
                        <Link to={`/applications/${app.id}`}>
                          <strong>{app.application_number}</strong>
                        </Link>
                      </td>
                      <td>{app.university_name || '—'}</td>
                      <td>{app.course_name || '—'}</td>
                      <td>{app.intake || '—'}</td>
                      <td><StatusBadge status={app.application_status} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}
      </div>
    )
  }

  const pendingDocs = documents.filter((doc) => doc.verification_status === 'PENDING')
  const moreInfoApps = applications.filter((app) => app.application_status === 'more_info')
  const approvedLinks = agencyLinks.filter((link) => link.status === 'APPROVED')
  const pendingLinks = agencyLinks.filter((link) => link.status === 'PENDING')
  const signupInviteUrl = user?.agency_invite_code
    ? `${window.location.origin}/signup?code=${encodeURIComponent(user.agency_invite_code)}`
    : ''

  return (
    <div className="page-stack">
      <section className="welcome-row">
        <div>
          <p className="eyebrow">AGENCY WORKSPACE</p>
          <h1>{user?.agency_name || 'Agency dashboard'}</h1>
          <p className="muted-copy">
            Onboard or link students, verify documents side-by-side, and prepare or resubmit applications on their behalf.
          </p>
        </div>
        <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', alignItems: 'center' }}>
          {user?.agency_invite_code && (
            <button
              type="button"
              className="secondary-button"
              onClick={() => handleCopyText(user.agency_invite_code, 'code')}
              title="Copy your agency invite code"
            >
              <Copy size={15} /> Code: <strong>{user.agency_invite_code}</strong>{' '}
              ({copiedKey === 'code' ? 'Copied!' : 'Copy'})
            </button>
          )}
          {signupInviteUrl && (
            <button
              type="button"
              className="secondary-button"
              onClick={() => handleCopyText(signupInviteUrl, 'link')}
              title="Copy student registration invite link"
            >
              <Copy size={15} /> {copiedKey === 'link' ? 'Invite Link Copied!' : 'Copy Signup Link'}
            </button>
          )}
          <Link className="secondary-button" to="/courses">
            <Compass size={16} /> Explore courses
          </Link>
          <Link className="primary-button" to="/applications/new">
            <Plus size={16} /> New application
          </Link>
        </div>
      </section>

      <section className="stat-grid" aria-label="Agency statistics">
        <StatCard
          icon={Users}
          label="Approved students"
          value={students.length}
          note={`${pendingLinks.length} pending approval`}
          to="/students"
        />
        <StatCard
          icon={FileCheck2}
          label="Documents to verify"
          value={pendingDocs.length}
          note="Pending verification from linked students"
          to="/documents"
        />
        <StatCard
          icon={AlertCircle}
          label="Need response"
          value={moreInfoApps.length}
          note="Applications in more_info status"
          to="/applications"
        />
        <StatCard
          icon={FileText}
          label="Total applications"
          value={applications.length}
          note={`${approvedLinks.length} approved student links`}
          to="/applications"
        />
      </section>

      <section className="detail-grid">
        <article className="panel dashboard-table-panel">
          <div className="panel-heading">
            <div>
              <h2>To-do: Documents to verify</h2>
              <p>Verify or reject pending files for linked students.</p>
            </div>
            <Link className="subtle-link" to="/documents">Open queue <ArrowUpRight size={14} /></Link>
          </div>
          {pendingDocs.length ? (
            <div className="table-scroll">
              <table className="data-table">
                <thead>
                  <tr><th>Document</th><th>Student</th><th>Status</th></tr>
                </thead>
                <tbody>
                  {pendingDocs.slice(0, 5).map((doc) => (
                    <tr key={doc.id}>
                      <td>
                        <strong>{doc.document_name}</strong>
                        <div style={{ fontSize: '11.5px', color: '#64748b' }}>{doc.document_category}</div>
                      </td>
                      <td>{doc.student_name || `Student #${doc.student}`}</td>
                      <td><StatusBadge status={doc.verification_status?.toLowerCase()} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <EmptyState
              title="No pending documents"
              description="All documents for your linked students have been reviewed."
            />
          )}
        </article>

        <article className="panel dashboard-table-panel">
          <div className="panel-heading">
            <div>
              <h2>To-do: Applications needing response</h2>
              <p>Applications returned by universities for more information.</p>
            </div>
            <Link className="subtle-link" to="/applications">All applications <ArrowUpRight size={14} /></Link>
          </div>
          {moreInfoApps.length ? (
            <div className="table-scroll">
              <table className="data-table">
                <thead>
                  <tr><th>Application</th><th>Student</th><th>Course</th><th>Status</th></tr>
                </thead>
                <tbody>
                  {moreInfoApps.slice(0, 5).map((app) => (
                    <tr key={app.id}>
                      <td>
                        <Link to={`/applications/${app.id}`}>
                          <strong>{app.application_number}</strong>
                        </Link>
                      </td>
                      <td>{app.student_name}</td>
                      <td>{app.course_name}</td>
                      <td><StatusBadge status={app.application_status} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <EmptyState
              title="No more-info requests"
              description="No linked applications are waiting for corrections."
            />
          )}
        </article>
      </section>

      <section className="panel dashboard-table-panel">
        <div className="panel-heading">
          <div>
            <h2>My students</h2>
            <p>Link status, pending document counts, and application stage.</p>
          </div>
          <Link className="subtle-link" to="/students">Manage students <ArrowUpRight size={14} /></Link>
        </div>
        {agencyLinks.length ? (
          <div className="table-scroll">
            <table className="data-table">
              <thead>
                <tr><th>Student</th><th>Link status</th><th>Pending docs</th><th>Applications</th><th>Latest stage</th></tr>
              </thead>
              <tbody>
                {agencyLinks.slice(0, 6).map((link) => (
                  <tr key={link.id}>
                    <td>
                      {link.status === 'APPROVED' ? (
                        <Link className="student-cell" to={`/students/${link.student}`}>
                          <span className="record-avatar">{link.student_name?.slice(0, 1) || 'S'}</span>
                          <span><strong>{link.student_name || `Student #${link.student}`}</strong><small>{link.student_email}</small></span>
                        </Link>
                      ) : (
                        <span><strong>{link.student_name || `Student #${link.student}`}</strong><div style={{ fontSize: '11.5px', color: '#64748b' }}>{link.student_email}</div></span>
                      )}
                    </td>
                    <td><StatusBadge status={link.status?.toLowerCase()} /></td>
                    <td>{link.pending_documents_count ?? 0}</td>
                    <td>{link.applications_count ?? 0}</td>
                    <td>
                      {link.latest_application_status
                        ? <StatusBadge status={link.latest_application_status} />
                        : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <EmptyState
            title="No students linked yet"
            description="Add a new student or send a link request from the My Students screen."
            action={<Link className="primary-button" to="/students">Add or link student</Link>}
          />
        )}
      </section>
    </div>
  )
}
