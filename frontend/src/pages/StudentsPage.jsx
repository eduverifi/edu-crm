import { useCallback, useEffect, useMemo, useState } from 'react'
import { ArrowUpRight, Plus, Search, Users } from 'lucide-react'
import { Link } from 'react-router-dom'

import { EmptyState, ErrorState, LoadingState } from '../components/Feedback'
import { getStudents } from '../services/studentService'

const pageSize = 10

export default function StudentsPage() {
  const [students, setStudents] = useState([])
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(1)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const load = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      setStudents(await getStudents())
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
    if (!query) return students
    return students.filter((student) =>
      [
        student.first_name,
        student.middle_name,
        student.last_name,
        student.email_address,
        student.mobile_number,
        student.applicant_type,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()
        .includes(query),
    )
  }, [students, search])

  const pages = Math.max(1, Math.ceil(filtered.length / pageSize))
  const visible = filtered.slice((page - 1) * pageSize, page * pageSize)

  if (loading) return <LoadingState label="Loading student records…" />
  if (error) return <ErrorState message={error} onRetry={load} />

  return (
    <div className="page-stack">
      <section className="page-heading">
        <div>
          <p className="eyebrow">STUDENT MANAGEMENT</p>
          <h1>Students</h1>
          <p className="muted-copy">Search and open the student records your account is authorized to access.</p>
        </div>
        <Link className="primary-button" to="/students/new">
          <Plus size={17} /> Register student
        </Link>
      </section>

      <section className="panel list-panel">
        <div className="list-toolbar">
          <div className="search-field">
            <Search size={18} />
            <input
              aria-label="Search students"
              onChange={(event) => {
                setSearch(event.target.value)
                setPage(1)
              }}
              placeholder="Search name, email, phone…"
              value={search}
            />
          </div>
          <span className="result-count">{filtered.length} records</span>
        </div>

        {visible.length ? (
          <>
            <div className="table-scroll">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Student</th>
                    <th>Email</th>
                    <th>Phone</th>
                    <th>Classification</th>
                    <th>Added</th>
                    <th><span className="sr-only">Open record</span></th>
                  </tr>
                </thead>
                <tbody>
                  {visible.map((student) => (
                    <tr key={student.id}>
                      <td>
                        <Link className="student-cell" to={`/students/${student.id}`}>
                          <span className="record-avatar">{student.first_name?.slice(0, 1) || 'S'}</span>
                          <span>
                            <strong>{`${student.first_name} ${student.last_name || ''}`.trim()}</strong>
                            <small>Student #{student.id}</small>
                          </span>
                        </Link>
                      </td>
                      <td>{student.email_address || '—'}</td>
                      <td>{student.mobile_number || '—'}</td>
                      <td>
                        <span className="classification-chip">
                          {student.applicant_type || 'Unclassified'}
                        </span>
                      </td>
                      <td>{student.created_at ? new Date(student.created_at).toLocaleDateString() : '—'}</td>
                      <td>
                        <Link className="icon-link" aria-label={`View ${student.first_name}`} to={`/students/${student.id}`}>
                          <ArrowUpRight size={17} />
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="pagination">
              <span>Page {page} of {pages}</span>
              <div>
                <button className="secondary-button" disabled={page === 1} onClick={() => setPage(page - 1)}>Previous</button>
                <button className="secondary-button" disabled={page === pages} onClick={() => setPage(page + 1)}>Next</button>
              </div>
            </div>
          </>
        ) : (
          <EmptyState
            title={search ? 'No matching students' : 'No student records yet'}
            description={search ? 'Try another name, email, phone, or classification.' : 'Create the first profile to start managing student information.'}
            action={
              !search && (
                <Link className="primary-button" to="/students/new">
                  <Users size={17} /> Register student
                </Link>
              )
            }
          />
        )}
      </section>
    </div>
  )
}
