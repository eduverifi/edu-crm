import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  ArrowLeft,
  ArrowUpRight,
  BookOpen,
  Building2,
  Check,
  Layers,
  Plus,
  Search,
  Users,
} from 'lucide-react'
import { Link } from 'react-router-dom'

import { EmptyState, ErrorState, LoadingState } from '../components/Feedback'
import {
  createCourse,
  createDepartment,
  getCourses,
  getDepartments,
  getUniversityProfile,
  setDepartmentStatus,
  toggleCourseStatus,
  updateCourse,
  updateDepartment,
  updateUniversityProfile,
} from '../services/universityService'

const emptyDeptForm = { name: '', code: '', description: '' }
const emptyCourseForm = {
  department_id: '',
  course_name: '',
  course_details: '',
  seat_available: 0,
  application_start_date: '',
  application_end_date: '',
}

function toProfileForm(data) {
  return {
    name: data.name || '',
    official_email: data.official_email || '',
    phone_number: data.phone_number || '',
    website: data.website || '',
    description: data.description || '',
    country: data.country || '',
    state: data.state || '',
    city: data.city || '',
    address_line_1: data.address_line_1 || '',
    address_line_2: data.address_line_2 || '',
    postal_code: data.postal_code || '',
    registration_number: data.registration_number || '',
  }
}

export default function UniversityPortalPage({ section = 'overview' }) {
  const [university, setUniversity] = useState(null)
  const [profileForm, setProfileForm] = useState(null)
  const [departments, setDepartments] = useState([])
  const [courses, setCourses] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [actionError, setActionError] = useState('')
  const [busyKey, setBusyKey] = useState('')

  const [savingProfile, setSavingProfile] = useState(false)

  const [showDeptForm, setShowDeptForm] = useState(false)
  const [editingDeptId, setEditingDeptId] = useState(null)
  const [deptForm, setDeptForm] = useState(emptyDeptForm)
  const [savingDept, setSavingDept] = useState(false)
  const [deptSearch, setDeptSearch] = useState('')
  const [deptStatusFilter, setDeptStatusFilter] = useState('ALL')

  const [showCourseForm, setShowCourseForm] = useState(false)
  const [editingCourseId, setEditingCourseId] = useState(null)
  const [courseForm, setCourseForm] = useState(emptyCourseForm)
  const [savingCourse, setSavingCourse] = useState(false)
  const [courseSearch, setCourseSearch] = useState('')
  const [courseStatusFilter, setCourseStatusFilter] = useState('ALL')

  const loadAll = useCallback(async ({ silent = false } = {}) => {
    if (!silent) setLoading(true)
    setError('')
    try {
      const [profileData, deptData, courseData] = await Promise.all([
        getUniversityProfile(),
        getDepartments(),
        getCourses(),
      ])
      setUniversity(profileData)
      setProfileForm(toProfileForm(profileData))
      setDepartments(deptData)
      setCourses(courseData)
    } catch (requestError) {
      if (silent) {
        setActionError(requestError.message)
      } else {
        setError(requestError.message)
      }
    } finally {
      if (!silent) setLoading(false)
    }
  }, [])

  useEffect(() => {
    loadAll()
  }, [loadAll])

  useEffect(() => {
    setActionError('')
    setShowDeptForm(false)
    setEditingDeptId(null)
    setShowCourseForm(false)
    setEditingCourseId(null)
  }, [section])

  const filteredDepartments = useMemo(() => {
    const query = deptSearch.trim().toLowerCase()
    return departments.filter((dept) => {
      const matchesStatus = deptStatusFilter === 'ALL' || dept.status === deptStatusFilter
      const matchesQuery =
        !query ||
        [dept.name, dept.code, dept.description]
          .filter(Boolean)
          .join(' ')
          .toLowerCase()
          .includes(query)
      return matchesStatus && matchesQuery
    })
  }, [departments, deptSearch, deptStatusFilter])

  const filteredCourses = useMemo(() => {
    const query = courseSearch.trim().toLowerCase()
    return courses.filter((course) => {
      const matchesStatus = courseStatusFilter === 'ALL' || course.status === courseStatusFilter
      const matchesQuery =
        !query ||
        [course.course_name, course.department_name, course.course_details]
          .filter(Boolean)
          .join(' ')
          .toLowerCase()
          .includes(query)
      return matchesStatus && matchesQuery
    })
  }, [courses, courseSearch, courseStatusFilter])

  async function handleSaveProfile(event) {
    event.preventDefault()
    setSavingProfile(true)
    setActionError('')
    try {
      const updated = await updateUniversityProfile(profileForm)
      setUniversity(updated)
      setProfileForm(toProfileForm(updated))
    } catch (requestError) {
      setActionError(requestError.message)
    } finally {
      setSavingProfile(false)
    }
  }

  function startAddDepartment() {
    setEditingDeptId(null)
    setDeptForm(emptyDeptForm)
    setShowDeptForm(true)
    setActionError('')
  }

  function startEditDepartment(department) {
    setEditingDeptId(department.id)
    setDeptForm({
      name: department.name || '',
      code: department.code || '',
      description: department.description || '',
    })
    setShowDeptForm(true)
    setActionError('')
  }

  async function handleSaveDepartment(event) {
    event.preventDefault()
    setSavingDept(true)
    setActionError('')
    try {
      if (editingDeptId) {
        await updateDepartment(editingDeptId, deptForm)
      } else {
        await createDepartment(deptForm)
      }
      setDeptForm(emptyDeptForm)
      setEditingDeptId(null)
      setShowDeptForm(false)
      await loadAll({ silent: true })
    } catch (requestError) {
      setActionError(requestError.message)
    } finally {
      setSavingDept(false)
    }
  }

  async function handleToggleDepartment(department) {
    const nextStatus = department.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE'
    setBusyKey(`dept-${department.id}`)
    setActionError('')
    try {
      await setDepartmentStatus(department.id, nextStatus)
      await loadAll({ silent: true })
    } catch (requestError) {
      setActionError(requestError.message)
    } finally {
      setBusyKey('')
    }
  }

  function startAddCourse() {
    const defaultDept = departments.find((d) => d.status === 'ACTIVE') || departments[0]
    setEditingCourseId(null)
    setCourseForm({
      ...emptyCourseForm,
      department_id: defaultDept ? String(defaultDept.id) : '',
    })
    setShowCourseForm(true)
    setActionError('')
  }

  function startEditCourse(course) {
    setEditingCourseId(course.course_id)
    setCourseForm({
      department_id: String(course.department_id || ''),
      course_name: course.course_name || '',
      course_details: course.course_details || '',
      seat_available: course.seat_available ?? 0,
      application_start_date: course.application_start_date || '',
      application_end_date: course.application_end_date || '',
    })
    setShowCourseForm(true)
    setActionError('')
  }

  async function handleSaveCourse(event) {
    event.preventDefault()
    if (
      courseForm.application_start_date &&
      courseForm.application_end_date &&
      courseForm.application_end_date < courseForm.application_start_date
    ) {
      setActionError('Application end date cannot be earlier than start date.')
      return
    }
    setSavingCourse(true)
    setActionError('')
    const payload = {
      ...courseForm,
      department_id: Number(courseForm.department_id),
      seat_available: Number(courseForm.seat_available),
    }
    try {
      if (editingCourseId) {
        await updateCourse(editingCourseId, payload)
      } else {
        await createCourse(payload)
      }
      setCourseForm(emptyCourseForm)
      setEditingCourseId(null)
      setShowCourseForm(false)
      await loadAll({ silent: true })
    } catch (requestError) {
      setActionError(requestError.message)
    } finally {
      setSavingCourse(false)
    }
  }

  async function handleToggleCourse(course) {
    setBusyKey(`course-${course.course_id}`)
    setActionError('')
    try {
      await toggleCourseStatus(course.course_id)
      await loadAll({ silent: true })
    } catch (requestError) {
      setActionError(requestError.message)
    } finally {
      setBusyKey('')
    }
  }

  if (loading) return <LoadingState label="Loading university workspace…" />
  if (error) return <ErrorState message={error} onRetry={() => loadAll()} />

  const activeDepartments = departments.filter((d) => d.status === 'ACTIVE')
  const activeCourses = courses.filter((c) => c.status === 'ACTIVE')
  const totalSeats = activeCourses.reduce((sum, item) => sum + Number(item.seat_available || 0), 0)

  return (
    <div className="page-stack">
      {actionError && <div className="inline-error" role="alert">{actionError}</div>}

      {section === 'overview' && (
        <>
          <section className="uni-hero-banner">
            <div>
              <p className="eyebrow">UNIVERSITY PORTAL</p>
              <h1>{university?.name || 'University Dashboard'}</h1>
              <p>
                {[university?.city, university?.state, university?.country].filter(Boolean).join(', ') ||
                  'Manage your institutional profile, academic departments, and courses.'}
              </p>
            </div>
            <div className="uni-hero-status">
              <small>Account Status</small>
              <strong>{university?.status || 'ACTIVE'}</strong>
            </div>
          </section>

          <section className="stat-grid" aria-label="University statistics">
            <article className="stat-card">
              <div className="stat-icon"><Building2 size={20} /></div>
              <div className="stat-card-copy">
                <span>Account Status</span>
                <strong>{university?.status || 'ACTIVE'}</strong>
                <small>{university?.official_email || 'Official email not set'}</small>
              </div>
            </article>
            <article className="stat-card">
              <div className="stat-icon"><Layers size={20} /></div>
              <div className="stat-card-copy">
                <span>Departments</span>
                <strong>{departments.length}</strong>
                <small>{activeDepartments.length} active</small>
              </div>
            </article>
            <article className="stat-card">
              <div className="stat-icon"><BookOpen size={20} /></div>
              <div className="stat-card-copy">
                <span>Courses</span>
                <strong>{courses.length}</strong>
                <small>{activeCourses.length} active</small>
              </div>
            </article>
            <article className="stat-card">
              <div className="stat-icon"><Users size={20} /></div>
              <div className="stat-card-copy">
                <span>Open Seats</span>
                <strong>{totalSeats}</strong>
                <small>Across active courses</small>
              </div>
            </article>
          </section>

          <section className="dashboard-columns">
            <article className="panel">
              <div className="panel-heading">
                <div>
                  <h2>Departments</h2>
                  <p>Academic units under {university?.name}</p>
                </div>
                <Link className="subtle-link" to="/university/departments">
                  View all <ArrowUpRight size={14} />
                </Link>
              </div>
              {departments.length ? (
                <div className="record-list">
                  {departments.slice(0, 5).map((dept) => (
                    <div className="record-row" key={dept.id}>
                      <span className="record-avatar record-avatar-blue">
                        {dept.code?.slice(0, 2) || 'DP'}
                      </span>
                      <div className="record-main">
                        <strong>{dept.name}</strong>
                        <span>Code: {dept.code}</span>
                      </div>
                      <span className={`status-badge status-${dept.status.toLowerCase()}`}>
                        {dept.status}
                      </span>
                    </div>
                  ))}
                </div>
              ) : (
                <EmptyState
                  title="No departments yet"
                  description="Create your first department to start offering courses."
                />
              )}
            </article>

            <article className="panel">
              <div className="panel-heading">
                <div>
                  <h2>Institution Details</h2>
                  <p>Contact & registration overview</p>
                </div>
                <Link className="subtle-link" to="/university/profile">
                  Edit <ArrowUpRight size={14} />
                </Link>
              </div>
              <div className="info-grid" style={{ gridTemplateColumns: 'repeat(2, minmax(0, 1fr))' }}>
                <div className="info-item">
                  <span>Official Email</span>
                  <strong>{university?.official_email || '—'}</strong>
                </div>
                <div className="info-item">
                  <span>Phone Number</span>
                  <strong>{university?.phone_number || '—'}</strong>
                </div>
                <div className="info-item">
                  <span>Registration No.</span>
                  <strong>{university?.registration_number || '—'}</strong>
                </div>
                <div className="info-item">
                  <span>Website</span>
                  <strong>
                    {university?.website ? (
                      <a href={university.website} target="_blank" rel="noopener noreferrer">
                        {university.website}
                      </a>
                    ) : (
                      '—'
                    )}
                  </strong>
                </div>
                <div className="info-item full-span">
                  <span>Address</span>
                  <strong>
                    {[
                      university?.address_line_1,
                      university?.city,
                      university?.state,
                      university?.country,
                      university?.postal_code,
                    ]
                      .filter(Boolean)
                      .join(', ') || 'Not provided'}
                  </strong>
                </div>
              </div>
            </article>
          </section>
        </>
      )}

      {section === 'profile' && profileForm && (
        <div className="form-container">
          <Link className="back-link" to="/university/dashboard">
            <ArrowLeft size={16} /> Back to dashboard
          </Link>
          <section className="page-heading" style={{ marginTop: '14px' }}>
            <div>
              <p className="eyebrow">INSTITUTION PROFILE</p>
              <h1>University Profile</h1>
              <p className="muted-copy">Update your institutional details and contact information.</p>
            </div>
            <span className={`status-badge status-${(university?.status || 'active').toLowerCase()}`}>
              {university?.status || 'ACTIVE'}
            </span>
          </section>

          <form className="panel student-form" onSubmit={handleSaveProfile} style={{ marginTop: '18px' }}>
            <div className="form-grid">
              {[
                ['name', 'University Name *', 'text', true],
                ['official_email', 'Official Email', 'email', false],
                ['phone_number', 'Phone Number', 'tel', false],
                ['website', 'Website URL', 'url', false],
                ['registration_number', 'Registration Number', 'text', false],
                ['country', 'Country', 'text', false],
                ['state', 'State', 'text', false],
                ['city', 'City', 'text', false],
                ['address_line_1', 'Address Line 1', 'text', false],
                ['address_line_2', 'Address Line 2', 'text', false],
                ['postal_code', 'Postal Code', 'text', false],
              ].map(([field, label, type, required]) => (
                <label className="form-field" htmlFor={`uni-${field}`} key={field}>
                  <span>{label}</span>
                  <input
                    id={`uni-${field}`}
                    type={type}
                    required={required}
                    value={profileForm[field]}
                    onChange={(e) => setProfileForm({ ...profileForm, [field]: e.target.value })}
                  />
                </label>
              ))}
              <label className="form-field field-wide" htmlFor="uni-description">
                <span>Description</span>
                <textarea
                  id="uni-description"
                  rows="4"
                  value={profileForm.description}
                  onChange={(e) => setProfileForm({ ...profileForm, description: e.target.value })}
                />
              </label>
            </div>
            <div className="form-actions">
              <Link className="secondary-button" to="/university/dashboard">
                Cancel
              </Link>
              <button className="primary-button" disabled={savingProfile} type="submit">
                {savingProfile ? 'Saving…' : 'Save Profile'} <Check size={17} />
              </button>
            </div>
          </form>
        </div>
      )}

      {section === 'departments' && (
        <>
          <Link className="back-link" to="/university/dashboard">
            <ArrowLeft size={16} /> Back to dashboard
          </Link>
          <section className="page-heading">
            <div>
              <p className="eyebrow">ACADEMIC UNITS</p>
              <h1>Departments</h1>
              <p className="muted-copy">Manage academic departments for {university?.name}.</p>
            </div>
            <button
              className="primary-button"
              type="button"
              onClick={() => (showDeptForm ? setShowDeptForm(false) : startAddDepartment())}
            >
              <Plus size={17} /> {showDeptForm ? 'Close Form' : 'Add Department'}
            </button>
          </section>

          {showDeptForm && (
            <form className="panel student-form form-container" onSubmit={handleSaveDepartment}>
              <div className="panel-heading">
                <h2>{editingDeptId ? 'Edit Department' : 'New Department'}</h2>
              </div>
              <div className="form-grid">
                <label className="form-field" htmlFor="dept-name">
                  <span>Department Name *</span>
                  <input
                    id="dept-name"
                    required
                    placeholder="e.g. Computer Science"
                    value={deptForm.name}
                    onChange={(e) => setDeptForm({ ...deptForm, name: e.target.value })}
                  />
                </label>
                <label className="form-field" htmlFor="dept-code">
                  <span>Department Code *</span>
                  <input
                    id="dept-code"
                    required
                    placeholder="e.g. CSE"
                    value={deptForm.code}
                    onChange={(e) => setDeptForm({ ...deptForm, code: e.target.value })}
                  />
                </label>
                <label className="form-field field-wide" htmlFor="dept-desc">
                  <span>Description</span>
                  <textarea
                    id="dept-desc"
                    rows="3"
                    placeholder="Optional overview of the department"
                    value={deptForm.description}
                    onChange={(e) => setDeptForm({ ...deptForm, description: e.target.value })}
                  />
                </label>
              </div>
              <div className="form-actions">
                <button
                  className="secondary-button"
                  type="button"
                  onClick={() => {
                    setShowDeptForm(false)
                    setEditingDeptId(null)
                  }}
                >
                  Cancel
                </button>
                <button className="primary-button" disabled={savingDept} type="submit">
                  {savingDept ? 'Saving…' : editingDeptId ? 'Update Department' : 'Create Department'}
                </button>
              </div>
            </form>
          )}

          <section className="panel list-panel">
            <div className="list-toolbar">
              <div className="search-field">
                <Search size={18} />
                <input
                  aria-label="Search departments"
                  placeholder="Search by department name or code…"
                  value={deptSearch}
                  onChange={(e) => setDeptSearch(e.target.value)}
                />
              </div>
              <select
                aria-label="Filter departments by status"
                className="toolbar-select"
                value={deptStatusFilter}
                onChange={(e) => setDeptStatusFilter(e.target.value)}
              >
                <option value="ALL">All statuses</option>
                <option value="ACTIVE">Active</option>
                <option value="INACTIVE">Inactive</option>
              </select>
              <span className="result-count">{filteredDepartments.length} records</span>
            </div>

            {filteredDepartments.length ? (
              <div className="table-scroll">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Department</th>
                      <th>Code</th>
                      <th>Description</th>
                      <th>Status</th>
                      <th>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredDepartments.map((dept) => {
                      const isBusy = busyKey === `dept-${dept.id}`
                      return (
                        <tr key={dept.id}>
                          <td><strong>{dept.name}</strong></td>
                          <td>{dept.code}</td>
                          <td>{dept.description || '—'}</td>
                          <td>
                            <span className={`status-badge status-${dept.status.toLowerCase()}`}>
                              {dept.status}
                            </span>
                          </td>
                          <td>
                            <div className="table-actions" style={{ gap: '8px' }}>
                              <button
                                type="button"
                                className="secondary-button compact-button"
                                disabled={isBusy}
                                onClick={() => startEditDepartment(dept)}
                              >
                                Edit
                              </button>
                              <button
                                type="button"
                                className="secondary-button compact-button"
                                disabled={isBusy}
                                onClick={() => handleToggleDepartment(dept)}
                              >
                                {isBusy
                                  ? 'Updating…'
                                  : dept.status === 'ACTIVE'
                                    ? 'Deactivate'
                                    : 'Activate'}
                              </button>
                            </div>
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            ) : (
              <EmptyState
                title={departments.length ? 'No matching departments' : 'No departments yet'}
                description={
                  departments.length
                    ? 'Try clearing your search or status filter.'
                    : 'Add your first department before creating courses.'
                }
              />
            )}
          </section>
        </>
      )}

      {section === 'courses' && (
        <>
          <Link className="back-link" to="/university/dashboard">
            <ArrowLeft size={16} /> Back to dashboard
          </Link>
          <section className="page-heading">
            <div>
              <p className="eyebrow">ACADEMIC PROGRAMS</p>
              <h1>Courses</h1>
              <p className="muted-copy">Manage course details, available seats, and application windows.</p>
            </div>
            <button
              className="primary-button"
              type="button"
              disabled={!departments.length}
              onClick={() => (showCourseForm ? setShowCourseForm(false) : startAddCourse())}
            >
              <Plus size={17} /> {showCourseForm ? 'Close Form' : 'Add Course'}
            </button>
          </section>

          {showCourseForm && (
            <form className="panel student-form form-container" onSubmit={handleSaveCourse}>
              <div className="panel-heading">
                <h2>{editingCourseId ? 'Edit Course' : 'New Course'}</h2>
              </div>
              <div className="form-grid">
                <label className="form-field" htmlFor="course-dept">
                  <span>Department *</span>
                  <select
                    id="course-dept"
                    required
                    value={courseForm.department_id}
                    onChange={(e) => setCourseForm({ ...courseForm, department_id: e.target.value })}
                  >
                    <option value="">Choose department</option>
                    {departments.map((dept) => (
                      <option key={dept.id} value={dept.id}>
                        {dept.name} ({dept.code})
                        {dept.status !== 'ACTIVE' ? ` — ${dept.status}` : ''}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="form-field" htmlFor="course-name">
                  <span>Course Name *</span>
                  <input
                    id="course-name"
                    required
                    placeholder="e.g. B.Tech Computer Science"
                    value={courseForm.course_name}
                    onChange={(e) => setCourseForm({ ...courseForm, course_name: e.target.value })}
                  />
                </label>
                <label className="form-field" htmlFor="course-seats">
                  <span>Available Seats *</span>
                  <input
                    id="course-seats"
                    type="number"
                    min="0"
                    required
                    value={courseForm.seat_available}
                    onChange={(e) => setCourseForm({ ...courseForm, seat_available: e.target.value })}
                  />
                </label>
                <label className="form-field" htmlFor="course-start">
                  <span>Application Start Date *</span>
                  <input
                    id="course-start"
                    type="date"
                    required
                    value={courseForm.application_start_date}
                    onChange={(e) =>
                      setCourseForm({ ...courseForm, application_start_date: e.target.value })
                    }
                  />
                </label>
                <label className="form-field" htmlFor="course-end">
                  <span>Application End Date *</span>
                  <input
                    id="course-end"
                    type="date"
                    required
                    value={courseForm.application_end_date}
                    onChange={(e) =>
                      setCourseForm({ ...courseForm, application_end_date: e.target.value })
                    }
                  />
                </label>
                <label className="form-field field-wide" htmlFor="course-details">
                  <span>Course Details</span>
                  <textarea
                    id="course-details"
                    rows="3"
                    placeholder="Eligibility, duration, or program highlights"
                    value={courseForm.course_details}
                    onChange={(e) => setCourseForm({ ...courseForm, course_details: e.target.value })}
                  />
                </label>
              </div>
              <div className="form-actions">
                <button
                  className="secondary-button"
                  type="button"
                  onClick={() => {
                    setShowCourseForm(false)
                    setEditingCourseId(null)
                  }}
                >
                  Cancel
                </button>
                <button className="primary-button" disabled={savingCourse} type="submit">
                  {savingCourse ? 'Saving…' : editingCourseId ? 'Update Course' : 'Create Course'}
                </button>
              </div>
            </form>
          )}

          <section className="panel list-panel">
            <div className="list-toolbar">
              <div className="search-field">
                <Search size={18} />
                <input
                  aria-label="Search courses"
                  placeholder="Search by course or department…"
                  value={courseSearch}
                  onChange={(e) => setCourseSearch(e.target.value)}
                />
              </div>
              <select
                aria-label="Filter courses by status"
                className="toolbar-select"
                value={courseStatusFilter}
                onChange={(e) => setCourseStatusFilter(e.target.value)}
              >
                <option value="ALL">All statuses</option>
                <option value="ACTIVE">Active</option>
                <option value="INACTIVE">Inactive</option>
              </select>
              <span className="result-count">{filteredCourses.length} records</span>
            </div>

            {filteredCourses.length ? (
              <div className="table-scroll">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Course</th>
                      <th>Department</th>
                      <th>Seats</th>
                      <th>Application Window</th>
                      <th>Status</th>
                      <th>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredCourses.map((course) => {
                      const isBusy = busyKey === `course-${course.course_id}`
                      return (
                        <tr key={course.course_id}>
                          <td><strong>{course.course_name}</strong></td>
                          <td>{course.department_name}</td>
                          <td>{course.seat_available}</td>
                          <td>{course.application_start_date} → {course.application_end_date}</td>
                          <td>
                            <span className={`status-badge status-${course.status.toLowerCase()}`}>
                              {course.status}
                            </span>
                          </td>
                          <td>
                            <div className="table-actions" style={{ gap: '8px' }}>
                              <button
                                type="button"
                                className="secondary-button compact-button"
                                disabled={isBusy}
                                onClick={() => startEditCourse(course)}
                              >
                                Edit
                              </button>
                              <button
                                type="button"
                                className="secondary-button compact-button"
                                disabled={isBusy}
                                onClick={() => handleToggleCourse(course)}
                              >
                                {isBusy
                                  ? 'Updating…'
                                  : course.status === 'ACTIVE'
                                    ? 'Deactivate'
                                    : 'Activate'}
                              </button>
                            </div>
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            ) : (
              <EmptyState
                title={courses.length ? 'No matching courses' : 'No courses yet'}
                description={
                  courses.length
                    ? 'Try clearing your search or status filter.'
                    : departments.length
                      ? 'Add your first course under one of your departments.'
                      : 'Create at least one department before adding courses.'
                }
              />
            )}
          </section>
        </>
      )}
    </div>
  )
}
