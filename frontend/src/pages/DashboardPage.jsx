import { useCallback, useEffect, useState } from 'react'
import {
  ArrowUpRight,
  FileCheck2,
  GraduationCap,
  Users,
} from 'lucide-react'
import { Link } from 'react-router-dom'

import { useAuth } from '../context/useAuth'
import { getApplications } from '../services/applicationService'
import { getStudents } from '../services/studentService'
import { EmptyState, ErrorState, LoadingState } from '../components/Feedback'
import StatusBadge from '../components/StatusBadge'

function StatCard({ icon: Icon, label, value, note }) {
  return (
    <article className="stat-card">
      <div className="stat-icon"><Icon size={20} /></div>
      <div className="stat-card-copy">
        <span>{label}</span>
        <strong>{value}</strong>
        <small>{note}</small>
      </div>
      <ArrowUpRight className="stat-arrow" size={17} />
    </article>
  )
}

export default function DashboardPage() {
  const { role, profile } = useAuth()
  const [data, setData] = useState({ students: [], applications: [] })
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const load = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const [students, applications] = await Promise.all([
        getStudents(),
        getApplications(),
      ])
      setData({ students, applications })
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    load()
  }, [load])

  if (loading) return <LoadingState label="Loading your dashboard…" />
  if (error) return <ErrorState message={error} onRetry={load} />

  const counts = data.applications.reduce((result, application) => {
    result[application.application_status] =
      (result[application.application_status] || 0) + 1
    return result
  }, {})
  const recentStudents = [...data.students]
    .sort((a, b) => new Date(b.created_at) - new Date(a.created_at))
    .slice(0, 5)
  const recentApplications = [...data.applications]
    .sort((a, b) => new Date(b.created_at) - new Date(a.created_at))
    .slice(0, 5)

  return (
    <div className="page-stack">
      <section className="welcome-row">
        <div>
          <p className="eyebrow">YOUR WORKSPACE</p>
          <h1>{role === 'AGENT' ? 'Good to see you' : `Welcome, ${profile?.first_name || 'student'}`}</h1>
          <p className="muted-copy">
            {role === 'AGENT'
              ? 'A live overview of the records available to your account.'
              : 'Your profile and application information, securely scoped to your account.'}
          </p>
        </div>
        {role === 'AGENT' && (
          <Link className="primary-button" to="/students/new">
            <Users size={17} /> Register student
          </Link>
        )}
      </section>

      <section className="stat-grid" aria-label="Workspace statistics">
        <StatCard
          icon={Users}
          label={role === 'AGENT' ? 'Students' : 'Your profile'}
          value={data.students.length}
          note="Records returned by the API"
        />
        <StatCard
          icon={FileCheck2}
          label="Applications"
          value={data.applications.length}
          note="Records accessible to your account"
        />
        <StatCard
          icon={GraduationCap}
          label="Under review"
          value={counts.under_review || 0}
          note="Current application status"
        />
        <StatCard
          icon={FileCheck2}
          label="Accepted"
          value={counts.accepted || 0}
          note="Current application status"
        />
      </section>

      <section className="dashboard-columns">
        <article className="panel">
          <div className="panel-heading">
            <div>
              <h2>{role === 'AGENT' ? 'Recent students' : 'Your profile'}</h2>
              <p>{role === 'AGENT' ? 'Latest records from the student API.' : 'Your linked profile information.'}</p>
            </div>
            {role === 'AGENT' && <Link className="subtle-link" to="/students">View all</Link>}
          </div>
          {role === 'STUDENT' ? (
            profile ? (
              <div className="profile-summary">
                <div className="large-avatar">{profile.first_name?.slice(0, 1) || 'S'}</div>
                <div>
                  <strong>{`${profile.first_name} ${profile.last_name || ''}`.trim()}</strong>
                  <span>{profile.email_address || 'No contact email on profile'}</span>
                  <Link to="/profile">Open profile <ArrowUpRight size={14} /></Link>
                </div>
              </div>
            ) : (
              <EmptyState title="Profile not linked yet" description="Your account is signed in, but no Student profile is linked to it." />
            )
          ) : recentStudents.length ? (
            <div className="record-list">
              {recentStudents.map((student) => (
                <Link className="record-row" key={student.id} to={`/students/${student.id}`}>
                  <div className="record-avatar">{student.first_name?.slice(0, 1) || 'S'}</div>
                  <div className="record-main">
                    <strong>{`${student.first_name} ${student.last_name || ''}`.trim()}</strong>
                    <span>{student.email_address || 'No email provided'}</span>
                  </div>
                  <span className="record-date">
                    {student.created_at ? new Date(student.created_at).toLocaleDateString() : '—'}
                  </span>
                </Link>
              ))}
            </div>
          ) : (
            <EmptyState title="No student records" description="The API returned no student profiles." />
          )}
        </article>

        <article className="panel">
          <div className="panel-heading">
            <div>
              <h2>Recent applications</h2>
              <p>Application records returned by Django.</p>
            </div>
            <Link className="subtle-link" to="/applications">View all</Link>
          </div>
          {recentApplications.length ? (
            <div className="record-list">
              {recentApplications.map((application) => (
                <Link className="record-row" key={application.id} to={`/applications/${application.id}`}>
                  <div className="record-avatar record-avatar-blue"><FileCheck2 size={17} /></div>
                  <div className="record-main">
                    <strong>{application.application_number}</strong>
                    <span>Student #{application.student_id ?? 'unassigned'} · {application.intake}</span>
                  </div>
                  <StatusBadge status={application.application_status} />
                </Link>
              ))}
            </div>
          ) : (
            <EmptyState title="No applications yet" description="No application records are available to this account." />
          )}
        </article>
      </section>
      <p className="data-note">Dashboard figures come from the authenticated API response; no demo counts are shown.</p>
    </div>
  )
}
