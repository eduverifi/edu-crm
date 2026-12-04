import { useCallback, useEffect, useMemo, useState } from 'react'
import { FileText, Plus, Search } from 'lucide-react'
import { Link } from 'react-router-dom'

import { EmptyState, ErrorState, LoadingState } from '../components/Feedback'
import StatusBadge from '../components/StatusBadge'
import { useAuth } from '../context/useAuth'
import { getApplications } from '../services/applicationService'

const pageSize = 10

export default function ApplicationsPage() {
  const { role } = useAuth()
  const [applications, setApplications] = useState([])
  const [search, setSearch] = useState('')
  const [status, setStatus] = useState('all')
  const [page, setPage] = useState(1)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const load = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      setApplications(await getApplications())
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    load()
  }, [load])

  const filtered = useMemo(() => {
    const query = search.trim().toLowerCase()
    return applications.filter((application) => {
      const matchesStatus = status === 'all' || application.application_status === status
      const matchesSearch =
        !query ||
        [
          application.application_number,
          application.student_name,
          application.university_name,
          application.course_name,
          application.intake,
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase()
          .includes(query)
      return matchesStatus && matchesSearch
    })
  }, [applications, search, status])

  const pages = Math.max(1, Math.ceil(filtered.length / pageSize))
  const visible = filtered.slice((page - 1) * pageSize, page * pageSize)

  if (loading) return <LoadingState label="Loading applications…" />
  if (error) return <ErrorState message={error} onRetry={load} />

  return (
    <div className="page-stack">
      <section className="page-heading">
        <div>
          <p className="eyebrow">APPLICATION MANAGEMENT</p>
          <h1>Applications</h1>
          <p className="muted-copy">
            {role === 'UNIVERSITY'
              ? 'Review student applications submitted to your university courses.'
              : 'Track and manage course applications.'}
          </p>
        </div>
        {role === 'AGENT' && (
          <Link className="primary-button" to="/applications/new">
            <Plus size={17} /> New application
          </Link>
        )}
      </section>

      <section className="panel list-panel">
        <div className="list-toolbar">
          <div className="search-field">
            <Search size={18} />
            <input
              aria-label="Search applications"
              onChange={(event) => {
                setSearch(event.target.value)
                setPage(1)
              }}
              placeholder="Search application number, student, university, course…"
              value={search}
            />
          </div>
          <select
            aria-label="Filter by status"
            className="toolbar-select"
            onChange={(event) => {
              setStatus(event.target.value)
              setPage(1)
            }}
            value={status}
          >
            <option value="all">All statuses</option>
            <option value="draft">Draft</option>
            <option value="ready">Ready</option>
            <option value="submitted">Submitted</option>
            <option value="under_review">Under review</option>
            <option value="more_info">More information</option>
            <option value="accepted">Accepted</option>
            <option value="rejected">Rejected</option>
          </select>
          <span className="result-count">{filtered.length} records</span>
        </div>

        {visible.length ? (
          <>
            <div className="table-scroll">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Application</th>
                    <th>Student</th>
                    <th>University</th>
                    <th>Course</th>
                    <th>Intake</th>
                    <th>Status</th>
                    <th>Submitted</th>
                  </tr>
                </thead>
                <tbody>
                  {visible.map((application) => (
                    <tr key={application.id}>
                      <td>
                        <Link className="application-cell" to={`/applications/${application.id}`}>
                          <span className="record-avatar record-avatar-blue"><FileText size={17} /></span>
                          <span>
                            <strong>{application.application_number}</strong>
                            <small>Record #{application.id}</small>
                          </span>
                        </Link>
                      </td>
                      <td>{application.student_name || `Student #${application.student ?? '—'}`}</td>
                      <td>{application.university_name || '—'}</td>
                      <td>{application.course_name || '—'}</td>
                      <td>{application.intake}</td>
                      <td><StatusBadge status={application.application_status} /></td>
                      <td>{application.submission_date || '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="pagination">
              <span>Page {page} of {pages}</span>
              <div>
                <button
                  className="secondary-button"
                  disabled={page === 1}
                  onClick={() => setPage(page - 1)}
                >
                  Previous
                </button>
                <button
                  className="secondary-button"
                  disabled={page === pages}
                  onClick={() => setPage(page + 1)}
                >
                  Next
                </button>
              </div>
            </div>
          </>
        ) : (
          <EmptyState
            title={search || status !== 'all' ? 'No matching applications' : 'No applications yet'}
            description={
              search || status !== 'all'
                ? 'Change the search or status filter and try again.'
                : role === 'AGENT'
                  ? 'Create an application record to begin tracking its progress.'
                  : 'There are no applications available to your account yet.'
            }
            action={
              search || status !== 'all' || role !== 'AGENT' ? null : (
                <Link className="primary-button" to="/applications/new">
                  <Plus size={17} /> New application
                </Link>
              )
            }
          />
        )}
      </section>
    </div>
  )
}
