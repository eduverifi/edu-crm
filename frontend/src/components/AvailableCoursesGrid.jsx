import { useMemo, useState } from 'react'
import { ArrowRight, BookOpen, Calendar, MapPin, Search, Users } from 'lucide-react'
import { Link } from 'react-router-dom'

import { EmptyState } from './Feedback'

export default function AvailableCoursesGrid({
  courses = [],
  universities = [],
  appliedCourseIds = [],
  title = 'Available Courses',
  subtitle = 'Browse active courses and click Apply Now to start an application.',
}) {
  const [search, setSearch] = useState('')
  const [universityFilter, setUniversityFilter] = useState('')
  const [countryFilter, setCountryFilter] = useState('')
  const [stateFilter, setStateFilter] = useState('')
  const [levelFilter, setLevelFilter] = useState('')
  const [intakeFilter, setIntakeFilter] = useState('')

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
  }, [courses, search, universityFilter, countryFilter, stateFilter, levelFilter, intakeFilter])

  return (
    <section className="panel list-panel">
      <div className="panel-heading">
        <div>
          <h2>{title}</h2>
          <p>{subtitle}</p>
        </div>
        <span className="result-count">{filteredCourses.length} courses</span>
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
      </div>

      {filteredCourses.length ? (
        <div className="courses-grid">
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
                  {courseIntake && (
                    <span>Intake: {courseIntake}</span>
                  )}
                  <span>
                    <Calendar size={14} /> {course.application_start_date} → {course.application_end_date}
                  </span>
                </div>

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

                  {appliedForSelectedIntake ? (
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
        />
      )}
    </section>
  )
}
