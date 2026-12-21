import { useCallback, useEffect, useMemo, useState } from 'react'
import { FileText, Plus, RotateCcw, Search, X } from 'lucide-react'
import { Link, useSearchParams } from 'react-router-dom'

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
  ['waitlisted', 'Waitlisted'],
  ['accepted', 'Accepted'],
  ['rejected', 'Rejected'],
]

const APPLICANT_TABS = [
  ['all', 'All'],
  ['draft', 'Draft'],
  ['ready', 'Ready'],
  ['submitted', 'Submitted'],
  ['under_review', 'Under review'],
  ['more_info', 'More info'],
  ['waitlisted', 'Waitlisted'],
  ['accepted', 'Accepted'],
  ['rejected', 'Rejected'],
]

export default function ApplicationsPage() {
  const { role } = useAuth()
  const [searchParams, setSearchParams] = useSearchParams()
  const canApply = role === 'AGENT'
  const isUniversity = role === 'UNIVERSITY'
  const initialCourseParam = searchParams.get('course') || 'all'

  const [applications, setApplications] = useState([])
  const [courses, setCourses] = useState([])
  const [universities, setUniversities] = useState([])
  const [search, setSearch] = useState('')
  const [status, setStatus] = useState('all')
  const [courseFilter, setCourseFilter] = useState(initialCourseParam)
  const [intakeFilter, setIntakeFilter] = useState('all')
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

  const courseOptions = useMemo(() => {
    const byId = new Map()
    if (isUniversity) {
      for (const course of courses) {
        byId.set(String(course.course_id), {
          id: String(course.course_id),
          name: course.course_name,
          universityName: '',
          intake: course.intake || '',
          count: 0,
        })
      }
    }
    for (const app of applications) {
      const key = String(app.course || '')
      if (!key) continue
      if (!byId.has(key)) {
        byId.set(key, {
          id: key,
          name: app.course_name || `Course #${key}`,
          universityName: isUniversity ? '' : (app.university_name || ''),
          intake: app.intake || '',
          count: 0,
        })
      }
      byId.get(key).count += 1
    }
    return [...byId.values()].sort((a, b) => a.name.localeCompare(b.name))
  }, [isUniversity, courses, applications])

  const intakeOptions = useMemo(() => {
    const counts = new Map()
    for (const app of applications) {
      if (courseFilter !== 'all' && String(app.course) !== String(courseFilter)) continue
      const intakeVal = (app.intake || '').trim()
      if (!intakeVal) continue
      counts.set(intakeVal, (counts.get(intakeVal) || 0) + 1)
    }
    return [...counts.entries()].map(([name, count]) => ({ name, count }))
  }, [applications, courseFilter])

  const courseAndIntakeScoped = useMemo(() => {
    return applications.filter((app) => {
      const matchesCourse =
        courseFilter === 'all' || String(app.course) === String(courseFilter)
      const matchesIntake =
        intakeFilter === 'all' || (app.intake || '').trim() === intakeFilter
      return matchesCourse && matchesIntake
    })
  }, [applications, courseFilter, intakeFilter])

  const statusCounts = useMemo(() => {
    const counts = { all: courseAndIntakeScoped.length }
    for (const app of courseAndIntakeScoped) {
      counts[app.application_status] = (counts[app.application_status] || 0) + 1
    }
    return counts
  }, [courseAndIntakeScoped])

  const filtered = useMemo(() => {
    const query = search.trim().toLowerCase()
    return courseAndIntakeScoped.filter((application) => {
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
  }, [courseAndIntakeScoped, search, status])

  function updateCourseFilter(nextCourse) {
    setCourseFilter(nextCourse)
    setIntakeFilter('all')
    setPage(1)
    if (nextCourse === 'all') {
      searchParams.delete('course')
    } else {
      searchParams.set('course', nextCourse)
    }
    setSearchParams(searchParams, { replace: true })
  }

  function resetAllFilters() {
    setSearch('')
    setStatus('all')
    setIntakeFilter('all')
    updateCourseFilter('all')
  }

  const hasActiveFilters =
    Boolean(search.trim()) || status !== 'all' || courseFilter !== 'all' || intakeFilter !== 'all'

  const pages = Math.max(1, Math.ceil(filtered.length / pageSize))
  const currentPage = Math.min(page, pages)
  const visible = filtered.slice((currentPage - 1) * pageSize, currentPage * pageSize)

  if (loading) return <LoadingState label="Loading applications…" />
  if (error) return <ErrorState message={error} onRetry={load} />

  const appliedCourseIds =
    role === 'STUDENT' ? applications.map((app) => app.course).filter(Boolean) : []
  const statusTabs = isUniversity ? UNIVERSITY_TABS : APPLICANT_TABS

  return (
    <div className="page-stack">
      <section className="page-heading">
        <div>
          <p className="eyebrow">APPLICATION MANAGEMENT</p>
          <h1>{isUniversity ? 'Admissions Queue' : 'Applications'}</h1>
          <p className="muted-copy">
            {isUniversity
              ? 'Filter by course, intake, or stage to review submitted applications and record decisions.'
              : role === 'AGENT'
                ? 'Prepare, filter by course, track, and submit applications on behalf of your approved linked students.'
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
        {courseOptions.length > 0 && (
          <div className="app-course-filter-bar">
            <span className="app-filter-label">Course-wise filter</span>
            <div className="quick-status-pills" style={{ marginBottom: 0 }} role="tablist" aria-label="Course-wise applications">
              <button
                type="button"
                role="tab"
                aria-selected={courseFilter === 'all'}
                className={`status-pill-btn${courseFilter === 'all' ? ' active' : ''}`}
                onClick={() => updateCourseFilter('all')}
              >
                All Courses ({applications.length})
              </button>
              {courseOptions.map((courseItem) => (
                <button
                  key={courseItem.id}
                  type="button"
                  role="tab"
                  aria-selected={courseFilter === courseItem.id}
                  className={`status-pill-btn${courseFilter === courseItem.id ? ' active' : ''}`}
                  onClick={() => updateCourseFilter(courseItem.id)}
                  title={courseItem.universityName ? `${courseItem.name} · ${courseItem.universityName}` : courseItem.name}
                >
                  {courseItem.name} ({courseItem.count})
                </button>
              ))}
            </div>
          </div>
        )}

        <div className="list-toolbar doc-filter-toolbar">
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
            {search && (
              <button
                type="button"
                className="search-clear-btn"
                aria-label="Clear search"
                onClick={() => {
                  setSearch('')
                  setPage(1)
                }}
              >
                <X size={14} />
              </button>
            )}
          </div>

          {courseOptions.length > 0 && (
            <select
              aria-label="Filter by course"
              className="toolbar-select"
              onChange={(event) => updateCourseFilter(event.target.value)}
              value={courseFilter}
            >
              <option value="all">All courses ({applications.length})</option>
              {courseOptions.map((courseItem) => (
                <option key={courseItem.id} value={courseItem.id}>
                  {courseItem.name}
                  {courseItem.universityName ? ` — ${courseItem.universityName}` : ''} ({courseItem.count})
                </option>
              ))}
            </select>
          )}

          {intakeOptions.length > 0 && (
            <select
              aria-label="Filter by intake"
              className="toolbar-select"
              onChange={(event) => {
                setIntakeFilter(event.target.value)
                setPage(1)
              }}
              value={intakeFilter}
            >
              <option value="all">All intakes</option>
              {intakeOptions.map((item) => (
                <option key={item.name} value={item.name}>
                  {item.name} ({item.count})
                </option>
              ))}
            </select>
          )}

          <select
            aria-label="Filter by status"
            className="toolbar-select"
            onChange={(event) => {
              setStatus(event.target.value)
              setPage(1)
            }}
            value={status}
          >
            {statusTabs.map(([tabKey, label]) => (
              <option key={tabKey} value={tabKey}>
                {tabKey === 'all' ? 'All statuses' : label} ({statusCounts[tabKey] || 0})
              </option>
            ))}
          </select>

          {hasActiveFilters && (
            <button
              type="button"
              className="secondary-button compact-button"
              onClick={resetAllFilters}
            >
              <RotateCcw size={14} /> Reset
            </button>
          )}

          <span className="result-count">
            {filtered.length} of {applications.length}
          </span>
        </div>

        {(applications.length > 0 || isUniversity) && (
          <div className="app-status-tabs-row" role="tablist" aria-label="Filter applications by status">
            {statusTabs.map(([tabKey, label]) => (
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
        )}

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
                          <div style={{ fontSize: '11.5px', color: '#b45309', marginTop: '3px', fontWeight: 500 }}>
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
            title={hasActiveFilters ? 'No matching applications' : 'No applications yet'}
            description={
              hasActiveFilters
                ? 'Change or reset your course, intake, status, or search filter and try again.'
                : canApply
                  ? 'Use Apply Now on any course card above or click New application.'
                  : role === 'STUDENT'
                    ? 'Applications are created and submitted through your linked agency. Connect with an agency on your Dashboard to apply.'
                    : 'There are no applications available to your account yet.'
            }
            action={
              hasActiveFilters ? (
                <button type="button" className="secondary-button" onClick={resetAllFilters}>
                  <RotateCcw size={14} /> Reset filters
                </button>
              ) : !canApply ? null : (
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
