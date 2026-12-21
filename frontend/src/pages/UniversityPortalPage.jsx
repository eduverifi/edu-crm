import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  Activity,
  ArrowLeft,
  ArrowUpRight,
  BookOpen,
  Check,
  Layers,
  Plus,
  Search,
  Users,
} from 'lucide-react'
import { Link } from 'react-router-dom'

import { EmptyState, ErrorState, LoadingState } from '../components/Feedback'
import StatusBadge from '../components/StatusBadge'
import UniversityProfileSection from '../components/UniversityProfileSection'
import { useAuth } from '../context/useAuth'
import { getApplications } from '../services/applicationService'
import { useSyncedError } from '../utils/alertBus'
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

const QUALIFICATION_LEVELS = [
  'Certificate',
  'Diploma',
  'Undergraduate',
  'Postgraduate',
  'Doctoral',
  'Other',
]

const DURATION_UNITS = ['Months', 'Years']
const STUDY_MODES = ['Full-time', 'Part-time']
const DELIVERY_MODES = ['On-campus', 'Online', 'Hybrid']

const emptyDeptForm = { name: '', code: '', description: '' }
const emptyCourseForm = {
  department_id: '',
  course_code: '',
  course_name: '',
  qualification_level: '',
  degree_type: '',
  course_duration: '',
  duration_unit: '',
  study_mode: '',
  delivery_mode: '',
  medium_of_instruction: '',
  course_description: '',
  course_details: '',
  seat_available: 0,
  application_start_date: '',
  application_end_date: '',
  intake: '',
}

function formatIntakeFromDate(dateIso) {
  if (!dateIso) return ''
  const parsed = new Date(`${dateIso}T00:00:00`)
  if (Number.isNaN(parsed.getTime())) return ''
  return parsed.toLocaleDateString('en-US', { month: 'long', year: 'numeric' })
}

function validateCourseForm(form) {
  const errors = {}
  if (!form.department_id) {
    errors.department_id = 'Please select a department.'
  }
  if (form.course_code.trim().length > 30) {
    errors.course_code = 'Course code cannot exceed 30 characters.'
  }
  if (!form.course_name.trim()) {
    errors.course_name = 'Course name is required.'
  }
  if (!form.qualification_level) {
    errors.qualification_level = 'Please select a qualification level.'
  }
  if (form.degree_type.trim().length > 120) {
    errors.degree_type = 'Degree type cannot exceed 120 characters.'
  }

  const durationRaw = String(form.course_duration ?? '').trim()
  const durationNum = Number(durationRaw)
  if (!durationRaw || !Number.isInteger(durationNum) || durationNum < 1) {
    errors.course_duration = 'Please enter a valid duration (1 or more).'
  }
  if (!form.duration_unit) {
    errors.duration_unit = 'Please select a duration unit.'
  }
  if (!form.study_mode) {
    errors.study_mode = 'Please select a study mode.'
  }
  if (!form.delivery_mode) {
    errors.delivery_mode = 'Please select a delivery mode.'
  }
  if (!form.medium_of_instruction.trim()) {
    errors.medium_of_instruction = 'Medium of instruction is required.'
  }

  const seatsRaw = String(form.seat_available ?? '').trim()
  const seatsNum = Number(seatsRaw)
  if (seatsRaw === '' || !Number.isInteger(seatsNum) || seatsNum < 0) {
    errors.seat_available = 'Available seats must be 0 or greater.'
  }
  if (!form.application_start_date) {
    errors.application_start_date = 'Application start date is required.'
  }
  if (!form.application_end_date) {
    errors.application_end_date = 'Application end date is required.'
  } else if (
    form.application_start_date &&
    form.application_end_date < form.application_start_date
  ) {
    errors.application_end_date = 'Application end date cannot be earlier than start date.'
  }
  return errors
}

function extractApiFieldErrors(payload) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return {}
  const fieldErrors = {}
  for (const [key, value] of Object.entries(payload)) {
    if (key === 'detail' || key === 'non_field_errors') continue
    if (Array.isArray(value)) {
      const text = value
        .map((item) => (typeof item === 'string' ? item : item?.message))
        .filter(Boolean)
        .join(' ')
      if (text) fieldErrors[key] = text
    } else if (typeof value === 'string' && value) {
      fieldErrors[key] = value
    }
  }
  return fieldErrors
}

function formatCourseDuration(course) {
  if (!course.course_duration) return '—'
  return course.duration_unit
    ? `${course.course_duration} ${course.duration_unit}`
    : String(course.course_duration)
}

export default function UniversityPortalPage({ section = 'overview' }) {
  const { user } = useAuth()
  const [university, setUniversity] = useState(null)
  const [departments, setDepartments] = useState([])
  const [courses, setCourses] = useState([])
  const [applications, setApplications] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [actionError, setActionError] = useState('')
  const [busyKey, setBusyKey] = useState('')

  useSyncedError(actionError, { title: 'University portal error' })

  const [showDeptForm, setShowDeptForm] = useState(false)
  const [editingDeptId, setEditingDeptId] = useState(null)
  const [deptForm, setDeptForm] = useState(emptyDeptForm)
  const [deptFieldErrors, setDeptFieldErrors] = useState({})
  const [savingDept, setSavingDept] = useState(false)
  const [deptSearch, setDeptSearch] = useState('')
  const [deptStatusFilter, setDeptStatusFilter] = useState('ALL')

  const [showCourseForm, setShowCourseForm] = useState(false)
  const [editingCourseId, setEditingCourseId] = useState(null)
  const [courseForm, setCourseForm] = useState(emptyCourseForm)
  const [courseFieldErrors, setCourseFieldErrors] = useState({})
  const [courseSuccess, setCourseSuccess] = useState('')
  const [savingCourse, setSavingCourse] = useState(false)
  const [courseSearch, setCourseSearch] = useState('')
  const [courseStatusFilter, setCourseStatusFilter] = useState('ALL')

  const loadAll = useCallback(async ({ silent = false } = {}) => {
    if (!silent) setLoading(true)
    setError('')
    try {
      const [profileData, deptData, courseData, appData] = await Promise.all([
        getUniversityProfile(),
        getDepartments(),
        getCourses(),
        getApplications().catch(() => []),
      ])
      setUniversity(profileData)
      setDepartments(deptData)
      setCourses(courseData)
      setApplications(appData)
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

  const hasLoadedRef = useRef(false)

  useEffect(() => {
    setActionError('')
    setCourseSuccess('')
    setCourseFieldErrors({})
    setShowDeptForm(false)
    setEditingDeptId(null)
    setShowCourseForm(false)
    setEditingCourseId(null)

    if (!hasLoadedRef.current) {
      hasLoadedRef.current = true
      loadAll()
    } else {
      loadAll({ silent: true })
    }
  }, [section, loadAll])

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
        [
          course.course_code,
          course.course_name,
          course.department_name,
          course.qualification_level,
          course.degree_type,
          course.study_mode,
          course.delivery_mode,
          course.medium_of_instruction,
          course.course_description,
          course.course_details,
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase()
          .includes(query)
      return matchesStatus && matchesQuery
    })
  }, [courses, courseSearch, courseStatusFilter])

  async function handleSaveProfile(payload) {
    const updated = await updateUniversityProfile(payload)
    setUniversity(updated)
    return updated
  }

  function startAddDepartment() {
    setEditingDeptId(null)
    setDeptForm(emptyDeptForm)
    setDeptFieldErrors({})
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
    setDeptFieldErrors({})
    setShowDeptForm(true)
    setActionError('')
  }

  async function handleSaveDepartment(event) {
    event.preventDefault()
    setActionError('')
    const validationErrors = {}
    const cleanName = deptForm.name.trim()
    const cleanCode = deptForm.code.trim()
    if (!cleanName) {
      validationErrors.name = 'Department name is required.'
    }
    if (!cleanCode) {
      validationErrors.code = 'Department code is required.'
    }
    if (Object.keys(validationErrors).length) {
      setDeptFieldErrors(validationErrors)
      setActionError('Please fill in all required department fields.')
      return
    }
    setDeptFieldErrors({})
    setSavingDept(true)
    const payload = {
      name: cleanName,
      code: cleanCode,
      description: deptForm.description.trim(),
    }
    try {
      if (editingDeptId) {
        await updateDepartment(editingDeptId, payload)
      } else {
        await createDepartment(payload)
      }
      setDeptForm(emptyDeptForm)
      setDeptFieldErrors({})
      setEditingDeptId(null)
      setShowDeptForm(false)
      await loadAll({ silent: true })
    } catch (requestError) {
      const apiErrors = extractApiFieldErrors(requestError.payload)
      if (Object.keys(apiErrors).length) setDeptFieldErrors(apiErrors)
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

  function updateCourseField(field, value) {
    setCourseForm((prev) => {
      const next = { ...prev, [field]: value }
      if (field === 'application_start_date') {
        const previousAuto = formatIntakeFromDate(prev.application_start_date)
        if (!prev.intake.trim() || prev.intake === previousAuto) {
          next.intake = formatIntakeFromDate(value)
        }
      }
      return next
    })
    setCourseFieldErrors((prev) => {
      if (!prev[field]) return prev
      const next = { ...prev }
      delete next[field]
      return next
    })
  }

  function closeCourseForm() {
    setShowCourseForm(false)
    setEditingCourseId(null)
    setCourseForm(emptyCourseForm)
    setCourseFieldErrors({})
    setActionError('')
  }

  function startAddCourse() {
    const defaultDept = departments.find((d) => d.status === 'ACTIVE') || departments[0]
    setEditingCourseId(null)
    setCourseForm({
      ...emptyCourseForm,
      department_id: defaultDept ? String(defaultDept.id) : '',
    })
    setCourseFieldErrors({})
    setCourseSuccess('')
    setShowCourseForm(true)
    setActionError('')
  }

  function startEditCourse(course) {
    setEditingCourseId(course.course_id)
    setCourseForm({
      department_id: String(course.department_id || ''),
      course_code: course.course_code || '',
      course_name: course.course_name || '',
      qualification_level: course.qualification_level || '',
      degree_type: course.degree_type || '',
      course_duration: course.course_duration ?? '',
      duration_unit: course.duration_unit || '',
      study_mode: course.study_mode || '',
      delivery_mode: course.delivery_mode || '',
      medium_of_instruction: course.medium_of_instruction || '',
      course_description: course.course_description || course.course_details || '',
      course_details: course.course_details || '',
      seat_available: course.seat_available ?? 0,
      application_start_date: course.application_start_date || '',
      application_end_date: course.application_end_date || '',
      intake: course.intake || formatIntakeFromDate(course.application_start_date),
    })
    setCourseFieldErrors({})
    setCourseSuccess('')
    setShowCourseForm(true)
    setActionError('')
  }

  async function handleSaveCourse(event) {
    event.preventDefault()
    const validationErrors = validateCourseForm(courseForm)
    if (Object.keys(validationErrors).length > 0) {
      setCourseFieldErrors(validationErrors)
      setActionError('Please review the highlighted fields and fix validation errors.')
      return
    }
    setSavingCourse(true)
    setActionError('')
    setCourseSuccess('')
    setCourseFieldErrors({})
    const payload = {
      department_id: Number(courseForm.department_id),
      course_code: courseForm.course_code.trim(),
      course_name: courseForm.course_name.trim(),
      qualification_level: courseForm.qualification_level,
      degree_type: courseForm.degree_type.trim(),
      course_duration: Number(courseForm.course_duration),
      duration_unit: courseForm.duration_unit,
      study_mode: courseForm.study_mode,
      delivery_mode: courseForm.delivery_mode,
      medium_of_instruction: courseForm.medium_of_instruction.trim(),
      course_description: courseForm.course_description.trim(),
      course_details: courseForm.course_details.trim(),
      seat_available: Number(courseForm.seat_available),
      application_start_date: courseForm.application_start_date,
      application_end_date: courseForm.application_end_date,
      intake: courseForm.intake.trim() || formatIntakeFromDate(courseForm.application_start_date),
    }
    try {
      if (editingCourseId) {
        await updateCourse(editingCourseId, payload)
        setCourseSuccess(`Course "${payload.course_name}" updated successfully.`)
      } else {
        await createCourse(payload)
        setCourseSuccess(`Course "${payload.course_name}" created successfully.`)
      }
      setCourseForm(emptyCourseForm)
      setEditingCourseId(null)
      setShowCourseForm(false)
      await loadAll({ silent: true })
    } catch (requestError) {
      const apiFieldErrors = extractApiFieldErrors(requestError.payload)
      setCourseFieldErrors(apiFieldErrors)
      setActionError(requestError.message)
    } finally {
      setSavingCourse(false)
    }
  }

  async function handleToggleCourse(course) {
    setBusyKey(`course-${course.course_id}`)
    setActionError('')
    setCourseSuccess('')
    try {
      const updated = await toggleCourseStatus(course.course_id)
      setCourseSuccess(
        `Course "${course.course_name}" is now ${updated?.status || (course.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE')}.`,
      )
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
  const pendingReviewApps = applications.filter((a) =>
    ['submitted', 'under_review', 'waitlisted'].includes(a.application_status),
  )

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
            <div className="uni-hero-actions">
              <div className="uni-hero-status">
                <small>Account Status</small>
                <strong>{university?.status || 'ACTIVE'}</strong>
              </div>
              <Link className="secondary-button" to="/applications">
                <Activity size={16} /> Admissions Queue ({pendingReviewApps.length})
              </Link>
            </div>
          </section>

          <section className="stat-grid" aria-label="University statistics">
            <Link className="stat-card stat-card-link" to="/applications">
              <div className="stat-icon"><Activity size={20} /></div>
              <div className="stat-card-copy">
                <span>Incoming Applications</span>
                <strong>{applications.length}</strong>
                <small>{pendingReviewApps.length} awaiting review</small>
              </div>
              <ArrowUpRight size={16} className="stat-arrow" />
            </Link>
            <Link className="stat-card stat-card-link" to="/university/departments">
              <div className="stat-icon"><Layers size={20} /></div>
              <div className="stat-card-copy">
                <span>Departments</span>
                <strong>{departments.length}</strong>
                <small>{activeDepartments.length} active</small>
              </div>
              <ArrowUpRight size={16} className="stat-arrow" />
            </Link>
            <Link className="stat-card stat-card-link" to="/university/courses">
              <div className="stat-icon"><BookOpen size={20} /></div>
              <div className="stat-card-copy">
                <span>Courses</span>
                <strong>{courses.length}</strong>
                <small>{activeCourses.length} active</small>
              </div>
              <ArrowUpRight size={16} className="stat-arrow" />
            </Link>
            <article className="stat-card">
              <div className="stat-icon"><Users size={20} /></div>
              <div className="stat-card-copy">
                <span>Open Seats</span>
                <strong>{totalSeats}</strong>
                <small>Across active courses</small>
              </div>
            </article>
          </section>

          <section className="panel dashboard-table-panel">
            <div className="panel-heading">
              <div>
                <h2>Recent Admissions Queue</h2>
                <p>Latest submitted applications awaiting review or decision.</p>
              </div>
              <Link className="subtle-link" to="/applications">
                Open admissions queue <ArrowUpRight size={14} />
              </Link>
            </div>
            {applications.length ? (
              <div className="table-scroll">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Application</th>
                      <th>Applicant</th>
                      <th>Course</th>
                      <th>Intake</th>
                      <th>Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {applications.slice(0, 5).map((app) => (
                      <tr key={app.id}>
                        <td>
                          <Link to={`/applications/${app.id}`}>
                            <strong>{app.application_number}</strong>
                          </Link>
                        </td>
                        <td>{app.student_name || `Student #${app.student}`}</td>
                        <td>{app.course_name || '—'}</td>
                        <td>{app.intake || '—'}</td>
                        <td><StatusBadge status={app.application_status} /></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <EmptyState
                title="No submitted applications yet"
                description="Once students or agencies submit applications to your open courses, they will appear here."
              />
            )}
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

      {section === 'profile' && university && (
        <UniversityProfileSection
          university={university}
          loginEmail={user?.email}
          onSaveProfile={handleSaveProfile}
        />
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
            <form className="panel student-form form-container" noValidate onSubmit={handleSaveDepartment}>
              <div className="panel-heading">
                <h2>{editingDeptId ? 'Edit Department' : 'New Department'}</h2>
              </div>
              <div className="form-grid">
                <label className="form-field" htmlFor="dept-name">
                  <span>Department Name <b>*</b></span>
                  <input
                    id="dept-name"
                    required
                    aria-invalid={Boolean(deptFieldErrors.name)}
                    placeholder="e.g. Computer Science"
                    value={deptForm.name}
                    onChange={(e) => {
                      setDeptForm({ ...deptForm, name: e.target.value })
                      setDeptFieldErrors((prev) => ({ ...prev, name: '' }))
                    }}
                  />
                  {deptFieldErrors.name && (
                    <span className="course-field-error">{deptFieldErrors.name}</span>
                  )}
                </label>
                <label className="form-field" htmlFor="dept-code">
                  <span>Department Code <b>*</b></span>
                  <input
                    id="dept-code"
                    required
                    aria-invalid={Boolean(deptFieldErrors.code)}
                    placeholder="e.g. CSE"
                    value={deptForm.code}
                    onChange={(e) => {
                      setDeptForm({ ...deptForm, code: e.target.value })
                      setDeptFieldErrors((prev) => ({ ...prev, code: '' }))
                    }}
                  />
                  {deptFieldErrors.code && (
                    <span className="course-field-error">{deptFieldErrors.code}</span>
                  )}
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
              <p className="muted-copy">
                Manage basic course information, academic structure, available seats, and application windows.
              </p>
            </div>
            <button
              className="primary-button"
              type="button"
              disabled={!departments.length}
              onClick={() => (showCourseForm ? closeCourseForm() : startAddCourse())}
            >
              <Plus size={17} /> {showCourseForm ? 'Close Form' : 'Add Course'}
            </button>
          </section>

          {courseSuccess && (
            <div className="course-success-banner" role="status">
              <span>{courseSuccess}</span>
              <button
                type="button"
                className="inline-dismiss"
                aria-label="Dismiss success message"
                onClick={() => setCourseSuccess('')}
              >
                ×
              </button>
            </div>
          )}

          {showCourseForm && (
            <form className="panel student-form form-container" onSubmit={handleSaveCourse} noValidate>
              <div className="panel-heading">
                <div>
                  <h2>{editingCourseId ? 'Edit Course' : 'Add New Course'}</h2>
                  <p>Complete basic information, course details, and admission window settings.</p>
                </div>
              </div>

              <div className="course-form-section">
                <div className="form-section-heading">
                  <span className="step-number">A</span>
                  <div>
                    <h2>SECTION A – Basic Information</h2>
                    <p>Department placement, course identifiers, qualification level, and degree title.</p>
                  </div>
                </div>
                <div className="form-grid">
                  <label className="form-field" htmlFor="course-dept">
                    <span>Department <b>*</b></span>
                    <select
                      id="course-dept"
                      required
                      aria-invalid={Boolean(courseFieldErrors.department_id)}
                      value={courseForm.department_id}
                      onChange={(e) => updateCourseField('department_id', e.target.value)}
                    >
                      <option value="">Choose department</option>
                      {departments.map((dept) => (
                        <option key={dept.id} value={dept.id}>
                          {dept.name} ({dept.code})
                          {dept.status !== 'ACTIVE' ? ` — ${dept.status}` : ''}
                        </option>
                      ))}
                    </select>
                    {courseFieldErrors.department_id && (
                      <span className="course-field-error">{courseFieldErrors.department_id}</span>
                    )}
                  </label>

                  <label className="form-field" htmlFor="course-code">
                    <span>Course Code</span>
                    <input
                      id="course-code"
                      type="text"
                      maxLength={30}
                      placeholder="e.g. CSE101"
                      aria-invalid={Boolean(courseFieldErrors.course_code)}
                      value={courseForm.course_code}
                      onChange={(e) => updateCourseField('course_code', e.target.value)}
                    />
                    {courseFieldErrors.course_code && (
                      <span className="course-field-error">{courseFieldErrors.course_code}</span>
                    )}
                  </label>

                  <label className="form-field field-wide" htmlFor="course-name">
                    <span>Course Name <b>*</b></span>
                    <input
                      id="course-name"
                      type="text"
                      maxLength={150}
                      required
                      placeholder="e.g. B.Tech Computer Science"
                      aria-invalid={Boolean(courseFieldErrors.course_name)}
                      value={courseForm.course_name}
                      onChange={(e) => updateCourseField('course_name', e.target.value)}
                    />
                    {courseFieldErrors.course_name && (
                      <span className="course-field-error">{courseFieldErrors.course_name}</span>
                    )}
                  </label>

                  <label className="form-field" htmlFor="course-qualification-level">
                    <span>Qualification Level <b>*</b></span>
                    <select
                      id="course-qualification-level"
                      required
                      aria-invalid={Boolean(courseFieldErrors.qualification_level)}
                      value={courseForm.qualification_level}
                      onChange={(e) => updateCourseField('qualification_level', e.target.value)}
                    >
                      <option value="">Choose qualification level</option>
                      {QUALIFICATION_LEVELS.map((level) => (
                        <option key={level} value={level}>
                          {level}
                        </option>
                      ))}
                    </select>
                    {courseFieldErrors.qualification_level && (
                      <span className="course-field-error">{courseFieldErrors.qualification_level}</span>
                    )}
                  </label>

                  <label className="form-field" htmlFor="course-degree-type">
                    <span>Degree Type</span>
                    <input
                      id="course-degree-type"
                      type="text"
                      maxLength={120}
                      placeholder="e.g. Bachelor of Technology"
                      aria-invalid={Boolean(courseFieldErrors.degree_type)}
                      value={courseForm.degree_type}
                      onChange={(e) => updateCourseField('degree_type', e.target.value)}
                    />
                    {courseFieldErrors.degree_type && (
                      <span className="course-field-error">{courseFieldErrors.degree_type}</span>
                    )}
                  </label>
                </div>
              </div>

              <div className="course-form-section">
                <div className="form-section-heading">
                  <span className="step-number">B</span>
                  <div>
                    <h2>SECTION B – Course Details</h2>
                    <p>Duration, study and delivery modes, language, and academic description.</p>
                  </div>
                </div>
                <div className="form-grid">
                  <label className="form-field" htmlFor="course-duration">
                    <span>Course Duration <b>*</b></span>
                    <input
                      id="course-duration"
                      type="number"
                      min="1"
                      step="1"
                      required
                      placeholder="e.g. 4"
                      aria-invalid={Boolean(courseFieldErrors.course_duration)}
                      value={courseForm.course_duration}
                      onChange={(e) => updateCourseField('course_duration', e.target.value)}
                    />
                    {courseFieldErrors.course_duration && (
                      <span className="course-field-error">{courseFieldErrors.course_duration}</span>
                    )}
                  </label>

                  <label className="form-field" htmlFor="course-duration-unit">
                    <span>Duration Unit <b>*</b></span>
                    <select
                      id="course-duration-unit"
                      required
                      aria-invalid={Boolean(courseFieldErrors.duration_unit)}
                      value={courseForm.duration_unit}
                      onChange={(e) => updateCourseField('duration_unit', e.target.value)}
                    >
                      <option value="">Choose duration unit</option>
                      {DURATION_UNITS.map((unit) => (
                        <option key={unit} value={unit}>
                          {unit}
                        </option>
                      ))}
                    </select>
                    {courseFieldErrors.duration_unit && (
                      <span className="course-field-error">{courseFieldErrors.duration_unit}</span>
                    )}
                  </label>

                  <label className="form-field" htmlFor="course-study-mode">
                    <span>Study Mode <b>*</b></span>
                    <select
                      id="course-study-mode"
                      required
                      aria-invalid={Boolean(courseFieldErrors.study_mode)}
                      value={courseForm.study_mode}
                      onChange={(e) => updateCourseField('study_mode', e.target.value)}
                    >
                      <option value="">Choose study mode</option>
                      {STUDY_MODES.map((mode) => (
                        <option key={mode} value={mode}>
                          {mode}
                        </option>
                      ))}
                    </select>
                    {courseFieldErrors.study_mode && (
                      <span className="course-field-error">{courseFieldErrors.study_mode}</span>
                    )}
                  </label>

                  <label className="form-field" htmlFor="course-delivery-mode">
                    <span>Delivery Mode <b>*</b></span>
                    <select
                      id="course-delivery-mode"
                      required
                      aria-invalid={Boolean(courseFieldErrors.delivery_mode)}
                      value={courseForm.delivery_mode}
                      onChange={(e) => updateCourseField('delivery_mode', e.target.value)}
                    >
                      <option value="">Choose delivery mode</option>
                      {DELIVERY_MODES.map((mode) => (
                        <option key={mode} value={mode}>
                          {mode}
                        </option>
                      ))}
                    </select>
                    {courseFieldErrors.delivery_mode && (
                      <span className="course-field-error">{courseFieldErrors.delivery_mode}</span>
                    )}
                  </label>

                  <label className="form-field field-wide" htmlFor="course-medium">
                    <span>Medium of Instruction <b>*</b></span>
                    <input
                      id="course-medium"
                      type="text"
                      maxLength={100}
                      required
                      placeholder="e.g. English"
                      aria-invalid={Boolean(courseFieldErrors.medium_of_instruction)}
                      value={courseForm.medium_of_instruction}
                      onChange={(e) => updateCourseField('medium_of_instruction', e.target.value)}
                    />
                    {courseFieldErrors.medium_of_instruction && (
                      <span className="course-field-error">{courseFieldErrors.medium_of_instruction}</span>
                    )}
                  </label>

                  <label className="form-field field-wide" htmlFor="course-description">
                    <span>Course Description</span>
                    <textarea
                      id="course-description"
                      rows="4"
                      placeholder="Describe the course curriculum, focus areas, and learning outcomes"
                      aria-invalid={Boolean(courseFieldErrors.course_description)}
                      value={courseForm.course_description}
                      onChange={(e) => updateCourseField('course_description', e.target.value)}
                    />
                    {courseFieldErrors.course_description && (
                      <span className="course-field-error">{courseFieldErrors.course_description}</span>
                    )}
                  </label>
                </div>
              </div>

              <div className="course-form-section">
                <div className="form-section-heading">
                  <span className="step-number">C</span>
                  <div>
                    <h2>SECTION C – Existing Admission Information</h2>
                    <p>Seat capacity and intake application window dates.</p>
                  </div>
                </div>
                <div className="form-grid">
                  <label className="form-field" htmlFor="course-seats">
                    <span>Available Seats <b>*</b></span>
                    <input
                      id="course-seats"
                      type="number"
                      min="0"
                      step="1"
                      required
                      placeholder="e.g. 60"
                      aria-invalid={Boolean(courseFieldErrors.seat_available)}
                      value={courseForm.seat_available}
                      onChange={(e) => updateCourseField('seat_available', e.target.value)}
                    />
                    {courseFieldErrors.seat_available && (
                      <span className="course-field-error">{courseFieldErrors.seat_available}</span>
                    )}
                  </label>

                  <label className="form-field" htmlFor="course-start">
                    <span>Application Start Date <b>*</b></span>
                    <input
                      id="course-start"
                      type="date"
                      required
                      aria-invalid={Boolean(courseFieldErrors.application_start_date)}
                      value={courseForm.application_start_date}
                      onChange={(e) => updateCourseField('application_start_date', e.target.value)}
                    />
                    {courseFieldErrors.application_start_date && (
                      <span className="course-field-error">{courseFieldErrors.application_start_date}</span>
                    )}
                  </label>

                  <label className="form-field" htmlFor="course-end">
                    <span>Application End Date <b>*</b></span>
                    <input
                      id="course-end"
                      type="date"
                      required
                      aria-invalid={Boolean(courseFieldErrors.application_end_date)}
                      value={courseForm.application_end_date}
                      onChange={(e) => updateCourseField('application_end_date', e.target.value)}
                    />
                    {courseFieldErrors.application_end_date && (
                      <span className="course-field-error">{courseFieldErrors.application_end_date}</span>
                    )}
                  </label>

                  <label className="form-field" htmlFor="course-intake">
                    <span>Intake (auto from start date)</span>
                    <input
                      id="course-intake"
                      type="text"
                      maxLength={100}
                      placeholder="e.g. September 2026"
                      aria-invalid={Boolean(courseFieldErrors.intake)}
                      value={courseForm.intake}
                      onChange={(e) => updateCourseField('intake', e.target.value)}
                    />
                    {courseFieldErrors.intake && (
                      <span className="course-field-error">{courseFieldErrors.intake}</span>
                    )}
                  </label>
                </div>
              </div>

              <div className="form-actions">
                <button
                  className="secondary-button"
                  type="button"
                  onClick={closeCourseForm}
                >
                  Cancel
                </button>
                <button className="primary-button" disabled={savingCourse} type="submit">
                  {savingCourse ? 'Saving…' : 'Save Course'} <Check size={16} />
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
                  placeholder="Search by code, course name, department, or level…"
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
                      <th>Course Code</th>
                      <th>Course Name</th>
                      <th>Department</th>
                      <th>Qualification Level</th>
                      <th>Duration</th>
                      <th>Seats</th>
                      <th>Intake</th>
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
                          <td>
                            {course.course_code ? (
                              <span className="course-code-pill">{course.course_code}</span>
                            ) : (
                              '—'
                            )}
                          </td>
                          <td>
                            <div className="course-name-cell">
                              <strong>{course.course_name}</strong>
                              {course.degree_type && (
                                <small className="course-subcopy">{course.degree_type}</small>
                              )}
                            </div>
                          </td>
                          <td>{course.department_name}</td>
                          <td>{course.qualification_level || '—'}</td>
                          <td>{formatCourseDuration(course)}</td>
                          <td>{course.seat_available}</td>
                          <td>{course.intake || formatIntakeFromDate(course.application_start_date) || '—'}</td>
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
