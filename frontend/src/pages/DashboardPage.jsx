import { useCallback, useEffect, useState } from 'react'
import { ArrowUpRight, Globe2, Plus, Users } from 'lucide-react'
import { Link } from 'react-router-dom'

import { EmptyState, ErrorState, LoadingState } from '../components/Feedback'
import { useAuth } from '../context/useAuth'
import { getStudents } from '../services/studentService'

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
  const [loading, setLoading] = useState(role === 'AGENT')
  const [error, setError] = useState('')

  const load = useCallback(async () => {
    if (role !== 'AGENT') return
    setLoading(true)
    setError('')
    try {
      setStudents(await getStudents())
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setLoading(false)
    }
  }, [role])

  useEffect(() => {
    load()
  }, [load])

  if (loading) return <LoadingState label="Loading your dashboard…" />
  if (error) return <ErrorState message={error} onRetry={load} />

  const currentMonth = new Date()
  const recentCount = students.filter((student) => {
    if (!student.created_at) return false
    const created = new Date(student.created_at)
    return created.getMonth() === currentMonth.getMonth()
      && created.getFullYear() === currentMonth.getFullYear()
  }).length
  const recentStudents = [...students]
    .sort((a, b) => new Date(b.created_at || 0) - new Date(a.created_at || 0))
    .slice(0, 5)

  if (role !== 'AGENT') {
    const studentName = profile ? getFullName(profile) : user?.name || 'Student'
    return (
      <div className="page-stack">
        <section className="welcome-row">
          <div>
            <p className="eyebrow">YOUR WORKSPACE</p>
            <h1>Welcome, {studentName}</h1>
            <p className="muted-copy">View and keep your student profile information up to date.</p>
          </div>
          {profile && <Link className="primary-button" to="/profile">View my profile <ArrowUpRight size={16} /></Link>}
        </section>
        {!profile && (
          <EmptyState
            title="Profile not linked yet"
            description="Your account is signed in, but no Student profile is linked to it."
          />
        )}
      </div>
    )
  }

  return (
    <div className="page-stack">
      <section className="welcome-row">
        <div>
          <p className="eyebrow">STUDENT MANAGEMENT</p>
          <h1>Agent dashboard</h1>
          <p className="muted-copy">A live overview of student profiles available to your account.</p>
        </div>
        <Link className="primary-button" to="/students/new">
          <Plus size={17} /> Register student
        </Link>
      </section>

      <section className="stat-grid" aria-label="Student statistics">
        <StatCard icon={Users} label="Total students" value={students.length} note="Profiles accessible to your account" />
        <StatCard
          icon={Globe2}
          label="Domestic students"
          value={students.filter((student) => student.applicant_type === 'DOMESTIC').length}
          note="Based on applicant classification"
        />
        <StatCard
          icon={Globe2}
          label="International students"
          value={students.filter((student) => student.applicant_type === 'INTERNATIONAL').length}
          note="Based on applicant classification"
        />
        <StatCard icon={Users} label="Added this month" value={recentCount} note="Created in the current calendar month" />
      </section>

      <section className="panel dashboard-table-panel">
        <div className="panel-heading">
          <div>
            <h2>Recently added students</h2>
            <p>Latest student profiles returned by the Django API.</p>
          </div>
          <Link className="subtle-link" to="/students">View all <ArrowUpRight size={14} /></Link>
        </div>
        {recentStudents.length ? (
          <div className="table-scroll">
            <table className="data-table">
              <thead>
                <tr><th>Student</th><th>Email</th><th>Classification</th><th>Date added</th></tr>
              </thead>
              <tbody>
                {recentStudents.map((student) => (
                  <tr key={student.id}>
                    <td>
                      <Link className="student-cell" to={`/students/${student.id}`}>
                        <span className="record-avatar">{student.first_name?.slice(0, 1) || 'S'}</span>
                        <span><strong>{getFullName(student) || `Student #${student.id}`}</strong><small>Student #{student.id}</small></span>
                      </Link>
                    </td>
                    <td>{student.email_address || '—'}</td>
                    <td>{student.applicant_type || 'Unclassified'}</td>
                    <td>{student.created_at ? new Date(student.created_at).toLocaleDateString() : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <EmptyState
            title="No student records"
            description="The API returned no student profiles."
            action={<Link className="primary-button" to="/students/new"><Plus size={16} /> Register student</Link>}
          />
        )}
      </section>
      <p className="data-note">Dashboard figures are calculated from records returned by your authenticated API session.</p>
    </div>
  )
}
