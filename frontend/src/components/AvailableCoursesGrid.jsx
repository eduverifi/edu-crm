import { useMemo, useState } from 'react'
import {
  ArrowRight,
  BookOpen,
  Calendar,
  CheckCircle2,
  Clock,
  Globe,
  MapPin,
  Search,
  Users,
} from 'lucide-react'
import { Link } from 'react-router-dom'

import { EmptyState } from './Feedback'
import { useAuth } from '../context/useAuth'

export default function AvailableCoursesGrid({
  courses = [],
  universities = [],
  appliedCourseIds = [],
  title = 'Available Courses',
  subtitle = 'Browse active courses and check admission dates, seats, and eligibility requirements.',
}) {
  const { role } = useAuth()
  const isAgent = role === 'AGENT'
  const [search, setSearch] = useState('')
  const [universityFilter, setUniversityFilter] = useState('')
  const [countryFilter, setCountryFilter] = useState('')
  const [stateFilter, setStateFilter] = useState('')
  const [levelFilter, setLevelFilter] = useState('')
  const [intakeFilter, setIntakeFilter] = useState('')
  const [openOnly, setOpenOnly] = useState(false)

  const appliedSet = useMemo(
    () => new Set(appliedCourseIds.map((id) => String(id))),
    [appliedCourseIds],
  )

  const countries = useMemo(
    () => [...new Set(courses.map((course) => course.university_country).filter(Boolean))].sort(),
    [courses],
  )

  const states = useMemo(
    () =>
      [
        ...new Set(
          courses
            .filter((course) => !countryFilter || course.university_country === countryFilter)
            .map((course) => course.university_state)
            .filter(Boolean),
        ),
      ].sort(),
    [courses, countryFilter],
  )

  const levels = useMemo(
    () => [...new Set(courses.map((course) => course.qualification_level).filter(Boolean))].sort(),
    [courses],
  )

  const intakes = useMemo(
    () => [...new Set(courses.map((course) => course.intake).filter(Boolean))],
    [courses],
  )

  const filteredCourses = useMemo(() => {
    const query = search.trim().toLowerCase()
    return courses.filter((course) => {
      const isOpen = course.is_open !== false && Number(course.seat_available) > 0
      if (openOnly && !isOpen) return false
      const matchesUniversity =
        !universityFilter || String(course.university_id) === String(universityFilter)
      const matchesCountry =
        !countryFilter || String(course.university_country || '') === countryFilter
      const matchesState =
        !stateFilter || String(course.university_state || '') === stateFilter
      const matchesLevel =
        !levelFilter || String(course.qualification_level || '') === levelFilter
      const matchesIntake =
        !intakeFilter || String(course.intake || '') === intakeFilter
      const matchesQuery =
        !query ||
        [
          course.course_name,
          course.department_name,
          course.university_name,
          course.university_city,
          course.university_state,
          course.university_country,
          course.qualification_level,
          course.degree_type,
          course.intake,
          course.course_details,
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase()
          .includes(query)
      return (
        matchesUniversity &&
        matchesCountry &&
        matchesState &&
        matchesLevel &&
        matchesIntake &&
        matchesQuery
      )
    })
  }, [courses, search, universityFilter, countryFilter, stateFilter, levelFilter, intakeFilter, openOnly])

  const hasFilters = Boolean(
    search || universityFilter || countryFilter || stateFilter || levelFilter || intakeFilter || openOnly,
  )

  function clearFilters() {
    setSearch('')
    setUniversityFilter('')
    setCountryFilter('')
    setStateFilter('')
    setLevelFilter('')
    setIntakeFilter('')
    setOpenOnly(false)
  }

  return (
    <section className="panel list-panel">
      <div className="panel-heading" style={{ padding: '18px 18px 0' }}>
        <div>
          <h2>{title}</h2>
          <p>{subtitle}</p>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
          {hasFilters && (
            <button type="button" className="secondary-button compact-button" onClick={clearFilters}>
              Reset filters
            </button>
          )}
          <span className="result-count">{filteredCourses.length} courses</span>
        </div>
      </div>

      <div className="list-toolbar" style={{ flexWrap: 'wrap' }}>
        <div className="search-field">
          <Search size={18} />
          <input
            aria-label="Search available courses"
            placeholder="Search course, department, university, or location…"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
        </div>
        <select
          aria-label="Filter courses by country"
          className="toolbar-select"
          value={countryFilter}
          onChange={(event) => {
            setCountryFilter(event.target.value)
            setStateFilter('')
          }}
        >
          <option value="">All countries</option>
          {countries.map((country) => (
            <option key={country} value={country}>
              {country}
            </option>
          ))}
        </select>
        {states.length > 0 && (
          <select
            aria-label="Filter courses by state"
            className="toolbar-select"
            value={stateFilter}
            onChange={(event) => setStateFilter(event.target.value)}
          >
            <option value="">All states</option>
            {states.map((stateName) => (
              <option key={stateName} value={stateName}>
                {stateName}
              </option>
            ))}
          </select>
        )}
        <select
          aria-label="Filter courses by qualification level"
          className="toolbar-select"
          value={levelFilter}
          onChange={(event) => setLevelFilter(event.target.value)}
        >
          <option value="">All levels</option>
          {levels.map((level) => (
            <option key={level} value={level}>
              {level}
            </option>
          ))}
        </select>
        <select
          aria-label="Filter courses by university"
          className="toolbar-select"
          value={universityFilter}
          onChange={(event) => setUniversityFilter(event.target.value)}
        >
          <option value="">All universities</option>
          {universities.map((uni) => (
            <option key={uni.id} value={uni.id}>
              {uni.name}
            </option>
          ))}
        </select>
        <select
          aria-label="Check availability for intake"
          className="toolbar-select"
          value={intakeFilter}
          onChange={(event) => setIntakeFilter(event.target.value)}
        >
          <option value="">All intakes</option>
          {intakes.map((intake) => (
            <option key={intake} value={intake}>
              {intake}
            </option>
          ))}
        </select>
        <label className="checkbox-field" style={{ fontSize: '12.5px', minHeight: '36px' }}>
          <input
            type="checkbox"
            checked={openOnly}
            onChange={(event) => setOpenOnly(event.target.checked)}
          />
          <span>Open only</span>
        </label>
      </div>

      {filteredCourses.length ? (
        <div className="courses-grid" style={{ padding: '18px' }}>
          {filteredCourses.map((course) => {
            const isOpen = course.is_open !== false && Number(course.seat_available) > 0
            const closedLabel = course.closed_reason || 'Closed'
            const appliedIntakes = course.applied_intakes || []
            const courseIntake = course.intake || ''
            const targetIntake = intakeFilter || courseIntake
            const appliedForSelectedIntake = targetIntake
              ? appliedIntakes.some(
                  (item) => item.trim().toLowerCase() === targetIntake.trim().toLowerCase(),
                )
              : false
            const hasAnyApplication =
              appliedIntakes.length > 0 || appliedSet.has(String(course.course_id))
            const location = [course.university_city, course.university_state, course.university_country]
              .filter(Boolean)
              .join(', ')

            const applyParams = new URLSearchParams({
              university: String(course.university_id),
              course: String(course.course_id),
            })
            if (targetIntake) applyParams.set('intake', targetIntake)

            const durationText = course.course_duration
              ? `${course.course_duration} ${course.duration_unit || ''}`.trim()
              : ''
            const reqs = Array.isArray(course.requirements_checklist)
              ? course.requirements_checklist
              : []

            return (
              <article className="course-card" key={course.course_id}>
                <div className="course-card-top">
                  <span className="course-dept-tag">
                    {course.department_name}
                    {course.qualification_level ? ` · ${course.qualification_level}` : ''}
                  </span>
                  <span className={isOpen ? 'course-open-pill' : 'course-closed-pill'}>
                    {isOpen ? 'Open' : closedLabel}
                  </span>
                </div>

                <h3>{course.course_name}</h3>

                <p className="course-uni-line">
                  <BookOpen size={14} />
                  <strong>{course.university_name}</strong>
                  {location && (
                    <span className="course-location">
                      <MapPin size={13} /> {location}
                    </span>
                  )}
                </p>

                <p className="course-card-desc">
                  {course.course_details || 'Active academic program open for admissions.'}
                </p>

                <div className="course-card-meta">
                  <span>
                    <Users size={14} /> {course.seat_available} seats
                  </span>
                  {durationText && (
                    <span>
                      <Clock size={14} /> {durationText}
                    </span>
                  )}
                  {course.study_mode && (
                    <span>
                      <Globe size={14} /> {course.study_mode}
                      {course.delivery_mode ? ` · ${course.delivery_mode}` : ''}
                    </span>
                  )}
                  {courseIntake && (
                    <span>Intake: {courseIntake}</span>
                  )}
                  <span>
                    <Calendar size={14} /> {course.application_start_date} → {course.application_end_date}
                  </span>
                </div>

                {reqs.length > 0 && (
                  <div
                    style={{
                      padding: '8px 10px',
                      borderRadius: '8px',
                      background: '#f8fafc',
                      border: '1px solid #e2e8f0',
                      fontSize: '12px',
                      color: '#475569',
                    }}
                  >
                    <strong style={{ display: 'block', marginBottom: '4px', color: '#0f172a', fontSize: '11.5px' }}>
                      Required Documents
                    </strong>
                    {reqs.slice(0, 2).map((req, idx) => (
                      <div key={req.key || idx} style={{ display: 'flex', alignItems: 'center', gap: '5px' }}>
                        <CheckCircle2 size={12} color="#176b50" />
                        <span>{req.label || req.title || req}</span>
                      </div>
                    ))}
                  </div>
                )}

                <div className="course-card-footer">
                  {appliedForSelectedIntake ? (
                    <span className="course-applied-pill">Applied ({targetIntake})</span>
                  ) : hasAnyApplication ? (
                    <span className="course-applied-pill">
                      Applied{appliedIntakes.length ? ` (${appliedIntakes.join(', ')})` : ''}
                    </span>
                  ) : (
                    <span />
                  )}

                  {isAgent ? (
                    appliedForSelectedIntake ? (
                      <button
                        className="secondary-button compact-button"
                        disabled
                        type="button"
                      >
                        Applied
                      </button>
                    ) : isOpen ? (
                      <Link
                        className="primary-button compact-button"
                        to={`/applications/new?${applyParams.toString()}`}
                      >
                        Apply Now <ArrowRight size={14} />
                      </Link>
                    ) : (
                      <button
                        className="secondary-button compact-button"
                        disabled
                        type="button"
                      >
                        {closedLabel}
                      </button>
                    )
                  ) : (
                    <Link
                      className="secondary-button compact-button"
                      to={hasAnyApplication ? '/applications' : '/documents'}
                    >
                      {hasAnyApplication ? 'View Application' : 'Prepare Documents'} <ArrowRight size={14} />
                    </Link>
                  )}
                </div>
              </article>
            )
          })}
        </div>
      ) : (
        <EmptyState
          title="No matching courses"
          description="No active courses match your search or filter criteria."
          action={
            hasFilters ? (
              <button type="button" className="secondary-button" onClick={clearFilters}>
                Clear all filters
              </button>
            ) : null
          }
        />
      )}
    </section>
  )
}
