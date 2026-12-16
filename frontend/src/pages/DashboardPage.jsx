import { useCallback, useEffect, useState } from 'react'
import { AlertCircle, ArrowUpRight, Check, CheckCircle2, Circle, FileCheck2, ShieldAlert, Users, X } from 'lucide-react'
import { Link } from 'react-router-dom'

import { EmptyState, ErrorState, LoadingState } from '../components/Feedback'
import StatusBadge from '../components/StatusBadge'
import { useAuth } from '../context/useAuth'
import { getApplications } from '../services/applicationService'
import { getDocuments } from '../services/documentService'
import { connectAgencyByCode, getAgencyLinks, getMyProfile, getStudents, respondToAgencyLink } from '../services/studentService'

function StatCard({ icon: Icon, label, value, note }) {
  return (
    <article className="stat-card">
      <div className="stat-icon"><Icon size={20} /></div>
      <div className="stat-card-copy">
        <span>{label}</span>
        <strong>{value}</strong>
        <small>{note}</small>
      </div>
    </article>
  )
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
  const [documents, setDocuments] = useState([])
  const [studentProfile, setStudentProfile] = useState(profile)
  const [applications, setApplications] = useState([])
  const [respondingLinkId, setRespondingLinkId] = useState(null)
  const [inviteCodeInput, setInviteCodeInput] = useState('')
  const [connectingCode, setConnectingCode] = useState(false)
  const [connectMessage, setConnectMessage] = useState('')
  const [connectError, setConnectError] = useState('')
  const [copiedCode, setCopiedCode] = useState(false)
  const [loading, setLoading] = useState(role === 'AGENT' || role === 'STUDENT')
  const [error, setError] = useState('')

  const load = useCallback(async () => {
    if (role !== 'AGENT' && role !== 'STUDENT') return
    setLoading(true)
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
        const [profileData, appList] = await Promise.all([
          getMyProfile().catch((profileError) => {
            if (profileError.status === 404) return null
            throw profileError
          }),
          getApplications(),
        ])
        setStudentProfile(profileData)
        setApplications(appList)
      }
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setLoading(false)
    }
  }, [role])

  useEffect(() => {
    load()
  }, [load])

  async function handleRespondPendingLink(linkId, action) {
    setRespondingLinkId(linkId)
    setError('')
    try {
      await respondToAgencyLink(linkId, action, false)
      await load()
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setRespondingLinkId(null)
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
      await load()
    } catch (requestError) {
      setConnectError(requestError.message)
    } finally {
      setConnectingCode(false)
    }
  }

  async function handleCopyAgencyCode(code) {
    if (!code) return
    try {
      await navigator.clipboard.writeText(code)
      setCopiedCode(true)
      setTimeout(() => setCopiedCode(false), 2000)
    } catch {
      setCopiedCode(false)
    }
  }

  if (loading) return <LoadingState label="Loading your dashboard…" />
  if (error) return <ErrorState message={error} onRetry={load} />

  if (role !== 'AGENT') {
    const studentName = studentProfile ? getFullName(studentProfile) : user?.name || 'Student'
    const checklist = studentProfile?.profile_checklist || {}
    const checklistItems = [
      { key: 'profile', label: 'Personal & contact details', done: Boolean(checklist.profile), to: '/profile/edit' },
      { key: 'identity', label: 'Identity record', done: Boolean(checklist.identity), to: '/profile/edit' },
      { key: 'english_tests', label: 'English test record', done: Boolean(checklist.english_tests), to: '/profile/edit' },
      { key: 'education', label: 'Education history', done: Boolean(checklist.education), to: '/profile/edit' },
      { key: 'documents', label: 'Documents uploaded', done: Boolean(checklist.documents), to: '/documents' },
    ]
    const doneCount = checklistItems.filter((item) => item.done).length
    const allLinks = studentProfile?.linked_agencies || []
    const approvedAgencies = allLinks.filter((link) => link.status === 'APPROVED')
    const pendingRequests = allLinks.filter((link) => link.status === 'PENDING')

    return (
      <div className="page-stack">
        <section className="welcome-row">
          <div>
            <p className="eyebrow">STUDENT PORTAL</p>
            <h1>Welcome, {studentName}</h1>
            <p className="muted-copy">
              Complete your profile, upload documents, manage agency consent, and apply to open courses.
            </p>
          </div>
          <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
            {studentProfile && (
              <Link className="secondary-button" to="/profile">
                My profile <ArrowUpRight size={16} />
              </Link>
            )}
            <Link className="secondary-button" to="/documents">
              My documents
            </Link>
            <Link className="primary-button" to="/applications">
              My applications ({applications.length})
            </Link>
          </div>
        </section>

        {pendingRequests.length > 0 && (
          <div className="feedback-card" role="status" style={{ alignItems: 'flex-start' }}>
            <ShieldAlert size={20} />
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
                <h2>Readiness checklist ({doneCount}/{checklistItems.length})</h2>
                <p>
                  {approvedAgencies.length
                    ? 'You have a linked agency — attached documents must be verified before your agency submits an application.'
                    : 'Connect with an agency below — applications are prepared and submitted through your linked agency.'}
                </p>
              </div>
              <Link className="secondary-button compact-button" to="/profile/edit">
                Edit profile & records
              </Link>
            </div>
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))',
                gap: '10px',
              }}
            >
              {checklistItems.map((item) => (
                <Link
                  key={item.key}
                  to={item.to}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '8px',
                    padding: '10px 12px',
                    borderRadius: '10px',
                    border: '1px solid #e2e8f0',
                    background: item.done ? '#f0fdf4' : '#f8fafc',
                    color: item.done ? '#166534' : '#334155',
                    textDecoration: 'none',
                    fontWeight: 500,
                    fontSize: '13px',
                  }}
                >
                  {item.done ? <CheckCircle2 size={16} /> : <Circle size={16} />}
                  <span>{item.label}</span>
                </Link>
              ))}
            </div>
          </section>
        )}

        <section className="panel detail-main">
          <div className="panel-heading">
            <div>
              <h2>Agency Invite Code</h2>
              <p>Have an agency invite code? Enter it once to connect directly to your agency.</p>
            </div>
            {approvedAgencies.length > 0 && (
              <span className="result-count">
                Connected: {approvedAgencies.map((link) => link.agency_name).filter(Boolean).join(', ')}
              </span>
            )}
          </div>
          {connectError && <div className="inline-error" role="alert" style={{ marginBottom: '12px' }}>{connectError}</div>}
          {connectMessage && <div className="feedback-card" role="status" style={{ marginBottom: '12px' }}><span>{connectMessage}</span></div>}
          <form
            onSubmit={handleConnectByCode}
            style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', alignItems: 'center' }}
          >
            <input
              aria-label="Agency invite code"
              className="toolbar-select"
              style={{ flex: '1 1 240px', maxWidth: '340px' }}
              placeholder="Enter invite code (e.g. AGY7K4M2)"
              value={inviteCodeInput}
              onChange={(event) => setInviteCodeInput(event.target.value.toUpperCase())}
            />
            <button
              className="primary-button"
              disabled={!inviteCodeInput.trim() || connectingCode}
              type="submit"
            >
              {connectingCode ? 'Connecting…' : 'Connect'}
            </button>
          </form>
        </section>
      </div>
    )
  }

  const pendingDocs = documents.filter((doc) => doc.verification_status === 'PENDING')
  const moreInfoApps = applications.filter((app) => app.application_status === 'more_info')
  const approvedLinks = agencyLinks.filter((link) => link.status === 'APPROVED')
  const pendingLinks = agencyLinks.filter((link) => link.status === 'PENDING')

  return (
    <div className="page-stack">
      <section className="welcome-row">
        <div>
          <p className="eyebrow">AGENCY WORKSPACE</p>
          <h1>Agency dashboard</h1>
          <p className="muted-copy">
            Onboard or link students, verify documents, and prepare or resubmit applications on their behalf.
          </p>
        </div>
        <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', alignItems: 'center' }}>
          {user?.agency_invite_code && (
            <button
              type="button"
              className="secondary-button"
              onClick={() => handleCopyAgencyCode(user.agency_invite_code)}
              title="Share this code with students so they connect directly to your agency"
            >
              Invite Code: <strong>{user.agency_invite_code}</strong>{' '}
              ({copiedCode ? 'Copied' : 'Copy'})
            </button>
          )}
          <Link className="secondary-button" to="/students">
            My students ({approvedLinks.length})
          </Link>
          <Link className="primary-button" to="/documents">
            Documents to verify ({pendingDocs.length})
          </Link>
        </div>
      </section>

      <section className="stat-grid" aria-label="Agency statistics">
        <StatCard
          icon={Users}
          label="Approved students"
          value={students.length}
          note={`${pendingLinks.length} pending approval`}
        />
        <StatCard
          icon={FileCheck2}
          label="Documents to verify"
          value={pendingDocs.length}
          note="Pending verification from linked students"
        />
        <StatCard
          icon={AlertCircle}
          label="Need response"
          value={moreInfoApps.length}
          note="Applications in more_info status"
        />
        <StatCard
          icon={Users}
          label="Total applications"
          value={applications.length}
          note="Across linked students"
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
                        <div style={{ fontSize: '11px', color: '#64748b' }}>{doc.document_category}</div>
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
                        <span><strong>{link.student_name || `Student #${link.student}`}</strong><div style={{ fontSize: '11px', color: '#64748b' }}>{link.student_email}</div></span>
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
