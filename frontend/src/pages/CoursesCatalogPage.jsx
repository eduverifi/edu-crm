import { useCallback, useEffect, useState } from 'react'
import { Building2, Compass, GraduationCap, ShieldCheck } from 'lucide-react'
import { Link } from 'react-router-dom'

import AvailableCoursesGrid from '../components/AvailableCoursesGrid'
import { ErrorState, LoadingState } from '../components/Feedback'
import { useAuth } from '../context/useAuth'
import {
  getApplications,
  getCatalogCourses,
  getCatalogUniversities,
} from '../services/applicationService'

export default function CoursesCatalogPage() {
  const { role, profile } = useAuth()
  const [courses, setCourses] = useState([])
  const [universities, setUniversities] = useState([])
  const [applications, setApplications] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const load = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const [courseList, uniList, appList] = await Promise.all([
        getCatalogCourses(),
        getCatalogUniversities(),
        getApplications().catch(() => []),
      ])
      setCourses(courseList)
      setUniversities(uniList)
      setApplications(appList)
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    load()
  }, [load])

  if (loading) return <LoadingState label="Loading university course catalog…" />
  if (error) return <ErrorState message={error} onRetry={load} />

  const openCoursesCount = courses.filter(
    (c) => c.is_open !== false && Number(c.seat_available) > 0,
  ).length
  const appliedCourseIds =
    role === 'STUDENT' ? applications.map((app) => app.course).filter(Boolean) : []
  const approvedAgencies = (profile?.linked_agencies || []).filter(
    (link) => link.status === 'APPROVED',
  )

  return (
    <div className="page-stack">
      <section className="page-heading">
        <div>
          <p className="eyebrow">COURSE CATALOG</p>
          <h1>Explore Universities &amp; Programs</h1>
          <p className="muted-copy">
            {role === 'AGENT'
              ? 'Discover open university programs across partner institutions and launch student applications.'
              : 'Browse verified universities, compare program intakes, check document requirements, and coordinate with your advisor.'}
          </p>
        </div>
        {role === 'AGENT' ? (
          <Link className="primary-button" to="/applications/new">
            New Application
          </Link>
        ) : (
          <Link className="secondary-button" to="/documents">
            My Documents
          </Link>
        )}
      </section>

      <section className="stat-grid" aria-label="Catalog overview">
        <article className="stat-card">
          <div className="stat-icon"><Building2 size={20} /></div>
          <div className="stat-card-copy">
            <span>Active Universities</span>
            <strong>{universities.length}</strong>
            <small>Verified institutions</small>
          </div>
        </article>
        <article className="stat-card">
          <div className="stat-icon"><GraduationCap size={20} /></div>
          <div className="stat-card-copy">
            <span>Total Programs</span>
            <strong>{courses.length}</strong>
            <small>Across all qualification levels</small>
          </div>
        </article>
        <article className="stat-card">
          <div className="stat-icon"><Compass size={20} /></div>
          <div className="stat-card-copy">
            <span>Open for Admission</span>
            <strong>{openCoursesCount}</strong>
            <small>Accepting applications now</small>
          </div>
        </article>
        <article className="stat-card">
          <div className="stat-icon"><ShieldCheck size={20} /></div>
          <div className="stat-card-copy">
            <span>{role === 'STUDENT' ? 'My Applications' : 'Total Applications'}</span>
            <strong>{applications.length}</strong>
            <small>{role === 'STUDENT' ? 'Prepared via linked agency' : 'Active workspace records'}</small>
          </div>
        </article>
      </section>

      {role === 'STUDENT' && approvedAgencies.length === 0 && (
        <div className="feedback-card" role="status" style={{ justifyContent: 'space-between', flexWrap: 'wrap', alignItems: 'center' }}>
          <div>
            <strong>Connect with an advisory agency to apply</strong>
            <p>
              Applications are prepared and verified through an approved agency. Connect via invite code or directory on your Dashboard.
            </p>
          </div>
          <Link className="primary-button compact-button" to="/dashboard">
            Connect Agency
          </Link>
        </div>
      )}

      <AvailableCoursesGrid
        appliedCourseIds={appliedCourseIds}
        courses={courses}
        subtitle="Filter by country, state, qualification level, university, or intake."
        title="University Programs"
        universities={universities}
      />
    </div>
  )
}
