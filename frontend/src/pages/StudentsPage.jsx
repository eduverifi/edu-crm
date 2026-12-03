import { useCallback, useEffect, useMemo, useState } from 'react'
import { ArrowUpRight, Edit3, Plus, Search, Users } from 'lucide-react'
import { Link } from 'react-router-dom'

import { EmptyState, ErrorState, LoadingState } from '../components/Feedback'
import { getStudents } from '../services/studentService'

const pageSize = 10
const emptyFilters = {
  search: '',
  classification: '',
  nationality: '',
  gender: '',
  dateFrom: '',
  dateTo: '',
  sort: 'newest',
}

function getFullName(student) {
  return [student.first_name, student.middle_name, student.last_name]
    .filter(Boolean)
    .join(' ')
}

function getDate(value) {
  if (!value) return ''
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? '' : date.toISOString().slice(0, 10)
}

export default function StudentsPage() {
  const [students, setStudents] = useState([])
  const [filters, setFilters] = useState(emptyFilters)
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

  const nationalities = useMemo(
    () => [...new Set(students.map((student) => student.nationality).filter(Boolean))].sort(),
    [students],
  )
  const genders = useMemo(
    () => [...new Set(students.map((student) => student.gender).filter(Boolean))].sort(),
    [students],
  )
  const filtered = useMemo(() => {
    const query = filters.search.trim().toLowerCase()
    const result = students.filter((student) => {
      const matchesSearch = !query || [
        student.id,
        student.first_name,
        student.middle_name,
        student.last_name,
        student.email_address,
        student.mobile_number,
        student.applicant_type,
        student.nationality,
      ].filter((value) => value !== null && value !== undefined)
        .join(' ')
        .toLowerCase()
        .includes(query)
      const createdDate = getDate(student.created_at)
      return matchesSearch
        && (!filters.classification || student.applicant_type === filters.classification)
        && (!filters.nationality || student.nationality === filters.nationality)
        && (!filters.gender || student.gender === filters.gender)
        && (!filters.dateFrom || (createdDate && createdDate >= filters.dateFrom))
        && (!filters.dateTo || (createdDate && createdDate <= filters.dateTo))
    })

    return result.sort((a, b) => {
      if (filters.sort === 'name') return getFullName(a).localeCompare(getFullName(b))
      if (filters.sort === 'oldest') return new Date(a.created_at || 0) - new Date(b.created_at || 0)
      return new Date(b.created_at || 0) - new Date(a.created_at || 0)
    })
  }, [students, filters])

  const pages = Math.max(1, Math.ceil(filtered.length / pageSize))
  const visible = filtered.slice((page - 1) * pageSize, page * pageSize)
  const invalidDateRange = Boolean(filters.dateFrom && filters.dateTo && filters.dateFrom > filters.dateTo)

  function updateFilter(name, value) {
    setFilters((current) => ({ ...current, [name]: value }))
    setPage(1)
  }

  if (loading) return <LoadingState label="Loading student records…" />
  if (error) return <ErrorState message={error} onRetry={load} />

  return (
    <div className="page-stack">
      <section className="page-heading">
        <div>
          <p className="eyebrow">STUDENT MANAGEMENT</p>
          <h1>Students</h1>
          <p className="muted-copy">Search, filter, and manage the student records your account is authorized to access.</p>
        </div>
        <Link className="primary-button" to="/students/new">
          <Plus size={17} /> Register student
        </Link>
      </section>

      <section className="panel list-panel">
        <div className="list-toolbar student-filters">
          <div className="search-field">
            <Search size={18} />
            <input
              aria-label="Search by student ID, name, email or phone"
              onChange={(event) => updateFilter('search', event.target.value)}
              placeholder="Search ID, name, email, phone…"
              value={filters.search}
            />
          </div>
          <select aria-label="Filter by classification" className="toolbar-select" onChange={(event) => updateFilter('classification', event.target.value)} value={filters.classification}>
            <option value="">All classifications</option>
            <option value="DOMESTIC">Domestic</option>
            <option value="INTERNATIONAL">International</option>
          </select>
          <select aria-label="Filter by nationality" className="toolbar-select" onChange={(event) => updateFilter('nationality', event.target.value)} value={filters.nationality}>
            <option value="">All nationalities</option>
            {nationalities.map((nationality) => <option key={nationality} value={nationality}>{nationality}</option>)}
          </select>
          <select aria-label="Filter by gender" className="toolbar-select" onChange={(event) => updateFilter('gender', event.target.value)} value={filters.gender}>
            <option value="">All genders</option>
            {genders.map((gender) => <option key={gender} value={gender}>{gender}</option>)}
          </select>
          <label className="date-filter">From <input aria-label="Added from date" onChange={(event) => updateFilter('dateFrom', event.target.value)} type="date" value={filters.dateFrom} /></label>
          <label className="date-filter">To <input aria-label="Added to date" onChange={(event) => updateFilter('dateTo', event.target.value)} type="date" value={filters.dateTo} /></label>
          <select aria-label="Sort students" className="toolbar-select" onChange={(event) => updateFilter('sort', event.target.value)} value={filters.sort}>
            <option value="newest">Newest first</option>
            <option value="oldest">Oldest first</option>
            <option value="name">Name A–Z</option>
          </select>
          <span className="result-count">{filtered.length} records</span>
        </div>
        {invalidDateRange && <p className="filter-warning" role="alert">The start date must be on or before the end date.</p>}

        {visible.length ? (
          <>
            <div className="table-scroll">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Student</th>
                    <th>Email</th>
                    <th>Phone</th>
                    <th>Nationality</th>
                    <th>Classification</th>
                    <th>Added</th>
                    <th><span className="sr-only">Actions</span></th>
                  </tr>
                </thead>
                <tbody>
                  {visible.map((student) => (
                    <tr key={student.id}>
                      <td>
                        <Link className="student-cell" to={`/students/${student.id}`}>
                          <span className="record-avatar">{student.first_name?.slice(0, 1) || 'S'}</span>
                          <span>
                            <strong>{getFullName(student) || `Student #${student.id}`}</strong>
                            <small>Student #{student.id}</small>
                          </span>
                        </Link>
                      </td>
                      <td>{student.email_address || '—'}</td>
                      <td>{student.mobile_number || '—'}</td>
                      <td>{student.nationality || '—'}</td>
                      <td><span className="classification-chip">{student.applicant_type || 'Unclassified'}</span></td>
                      <td>{student.created_at ? new Date(student.created_at).toLocaleDateString() : '—'}</td>
                      <td>
                        <div className="table-actions">
                          <Link className="icon-link" aria-label={`View ${getFullName(student) || `student ${student.id}`}`} title="View profile" to={`/students/${student.id}`}>
                            <ArrowUpRight size={17} />
                          </Link>
                          <Link className="icon-link" aria-label={`Edit ${getFullName(student) || `student ${student.id}`}`} title="Edit student" to={`/students/${student.id}/edit`}>
                            <Edit3 size={16} />
                          </Link>
                        </div>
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
            title={students.length ? 'No matching students' : 'No student records yet'}
            description={students.length ? 'Adjust your search or filters to find a student.' : 'Create the first profile to start managing student information.'}
            action={
              !students.length && (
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
