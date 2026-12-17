import { useCallback, useEffect, useMemo, useState } from 'react'
import { FileText, Plus, Search } from 'lucide-react'
import { Link } from 'react-router-dom'

import AvailableCoursesGrid from '../components/AvailableCoursesGrid'
import { EmptyState, ErrorState, LoadingState } from '../components/Feedback'
import StatusBadge from '../components/StatusBadge'
import { useAuth } from '../context/useAuth'
import {
  getApplications,
  getCatalogCourses,
  getCatalogUniversities,
} from '../services/applicationService'
import { getCourses } from '../services/universityService'

const pageSize = 10

const UNIVERSITY_TABS = [
  ['all', 'All'],
  ['submitted', 'Submitted'],
  ['under_review', 'Under review'],
  ['more_info', 'More info'],
  ['accepted', 'Accepted'],
  ['rejected', 'Rejected'],
]

export default function ApplicationsPage() {
  const { role } = useAuth()
  const canApply = role === 'AGENT'
  const isUniversity = role === 'UNIVERSITY'
  const [applications, setApplications] = useState([])
  const [courses, setCourses] = useState([])
  const [universities, setUniversities] = useState([])
  const [search, setSearch] = useState('')
  const [status, setStatus] = useState('all')
  const [courseFilter, setCourseFilter] = useState('all')
  const [page, setPage] = useState(1)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const load = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const [appList, courseList, uniList] = await Promise.all([
        getApplications(),
        canApply ? getCatalogCourses() : isUniversity ? getCourses() : Promise.resolve([]),
        canApply ? getCatalogUniversities() : Promise.resolve([]),
      ])
      setApplications(appList)
      setCourses(courseList)
      setUniversities(uniList)
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setLoading(false)
    }
  }, [canApply, isUniversity])

  useEffect(() => {
    load()
  }, [load])

  const universityCourses = useMemo(() => {
    if (!isUniversity) return []
    const byId = new Map()
    for (const course of courses) {
      byId.set(String(course.course_id), {
        id: String(course.course_id),
        name: course.course_name,
        intake: course.intake || '',
        count: 0,
      })
    }
    for (const app of applications) {
      const key = String(app.course || '')
      if (!key) continue
      if (!byId.has(key)) {
        byId.set(key, {
          id: key,
          name: app.course_name || `Course #${key}`,
          intake: app.intake || '',
          count: 0,
        })
      }
      byId.get(key).count += 1
    }
    return [...byId.values()]
  }, [isUniversity, courses, applications])

  const courseScopedApplications = useMemo(() => {
    if (!isUniversity || courseFilter === 'all') return applications
    return applications.filter((app) => String(app.course) === String(courseFilter))
  }, [applications, isUniversity, courseFilter])

  const statusCounts = useMemo(() => {
    const counts = { all: courseScopedApplications.length }
    for (const app of courseScopedApplications) {
      counts[app.application_status] = (counts[app.application_status] || 0) + 1
    }
    return counts
  }, [courseScopedApplications])

  const filtered = useMemo(() => {
    const query = search.trim().toLowerCase()
    return courseScopedApplications.filter((application) => {
      const matchesStatus = status === 'all' || application.application_status === status
      const matchesSearch =
        !query ||
        [
          application.application_number,
          application.student_name,
          application.university_name,
          application.course_name,
          application.intake,
          application.channel,
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase()
          .includes(query)
      return matchesStatus && matchesSearch
    })
  }, [courseScopedApplications, search, status])

  const pages = Math.max(1, Math.ceil(filtered.length / pageSize))
  const currentPage = Math.min(page, pages)
  const visible = filtered.slice((currentPage - 1) * pageSize, currentPage * pageSize)

  if (loading) return <LoadingState label="Loading applications…" />
  if (error) return <ErrorState message={error} onRetry={load} />

  const appliedCourseIds =
    role === 'STUDENT' ? applications.map((app) => app.course).filter(Boolean) : []

  return (
    <div className="page-stack">
      <section className="page-heading">
        <div>
          <p className="eyebrow">APPLICATION MANAGEMENT</p>
          <h1>{isUniversity ? 'Admissions Queue' : 'Applications'}</h1>
          <p className="muted-copy">
            {isUniversity
              ? 'Review submitted applications for your university, inspect dossiers, and record decisions.'
              : role === 'AGENT'
                ? 'Prepare, track, and submit applications on behalf of your approved linked students.'
                : 'Track applications prepared and submitted on your behalf by your linked agency.'}
          </p>
        </div>
        {canApply && (
          <Link className="primary-button" to="/applications/new">
            <Plus size={17} /> New application
          </Link>
        )}
      </section>

      {canApply && (
        <AvailableCoursesGrid
          appliedCourseIds={appliedCourseIds}
          courses={courses}
          subtitle="Filter by country, state, level, or intake and click Apply Now to start a draft."
          title="Available Courses"
          universities={universities}
        />
      )}

      <section className="panel list-panel">
        {isUniversity && (
          <>
            {universityCourses.length > 0 && (
              <div
                className="quick-status-pills"
                style={{ marginBottom: '12px' }}
                role="tablist"
                aria-label="Course-wise applications"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={courseFilter === 'all'}
                  className={`status-pill-btn${courseFilter === 'all' ? ' active' : ''}`}
                  onClick={() => {
                    setCourseFilter('all')
                    setPage(1)
                  }}
                >
                  All Courses ({applications.length})
                </button>
                {universityCourses.map((courseItem) => (
                  <button
                    key={courseItem.id}
                    type="button"
                    role="tab"
                    aria-selected={courseFilter === courseItem.id}
                    className={`status-pill-btn${courseFilter === courseItem.id ? ' active' : ''}`}
                    onClick={() => {
                      setCourseFilter(courseItem.id)
                      setPage(1)
                    }}
                  >
                    {courseItem.name} ({courseItem.count})
                  </button>
                ))}
              </div>
            )}
            <div className="quick-status-pills" style={{ marginBottom: '14px' }} role="tablist" aria-label="Application queue tabs">
              {UNIVERSITY_TABS.map(([tabKey, label]) => (
                <button
                  key={tabKey}
                  type="button"
                  role="tab"
                  aria-selected={status === tabKey}
                  className={`status-pill-btn${status === tabKey ? ' active' : ''}`}
                  onClick={() => {
                    setStatus(tabKey)
                    setPage(1)
                  }}
                >
                  {label} ({statusCounts[tabKey] || 0})
                </button>
              ))}
            </div>
          </>
        )}

        <div className="list-toolbar">
          <div className="search-field">
            <Search size={18} />
            <input
              aria-label="Search applications"
              onChange={(event) => {
                setSearch(event.target.value)
                setPage(1)
              }}
              placeholder="Search application number, student, university, course, channel…"
              value={search}
            />
          </div>
          {isUniversity && universityCourses.length > 0 && (
            <select
              aria-label="Filter by course"
              className="toolbar-select"
              onChange={(event) => {
                setCourseFilter(event.target.value)
                setPage(1)
              }}
              value={courseFilter}
            >
              <option value="all">All courses ({applications.length})</option>
              {universityCourses.map((courseItem) => (
                <option key={courseItem.id} value={courseItem.id}>
                  {courseItem.name} ({courseItem.count})
                </option>
              ))}
            </select>
          )}
          {!isUniversity && (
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
          )}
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
                    <th>Channel</th>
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
                      <td>
                        <div>{application.channel || 'Direct (Student)'}</div>
                        {isUniversity && application.possible_duplicate && (
                          <span
                            className="status-badge status-more-info"
                            style={{ marginTop: '4px', display: 'inline-block', fontSize: '11px' }}
                            title={(application.duplicate_signals || []).join('; ')}
                          >
                            Possible duplicate
                          </span>
                        )}
                      </td>
                      <td>
                        <StatusBadge status={application.application_status} />
                        {application.awaiting_student_confirmation && (
                          <div style={{ fontSize: '11px', color: '#b45309', marginTop: '3px', fontWeight: 500 }}>
                            Awaiting student confirmation
                          </div>
                        )}
                      </td>
                      <td>{application.submission_date || '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="pagination">
              <span>Page {currentPage} of {pages}</span>
              <div>
                <button
                  className="secondary-button"
                  disabled={currentPage === 1}
                  onClick={() => setPage(currentPage - 1)}
                >
                  Previous
                </button>
                <button
                  className="secondary-button"
                  disabled={currentPage === pages}
                  onClick={() => setPage(currentPage + 1)}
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
                : canApply
                  ? 'Use Apply Now on any course card above or click New application.'
                  : role === 'STUDENT'
                    ? 'Applications are created and submitted through your linked agency. Connect with an agency on your Dashboard to apply.'
                    : 'There are no applications available to your account yet.'
            }
            action={
              search || status !== 'all' || !canApply ? null : (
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
