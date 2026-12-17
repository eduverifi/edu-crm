import { useEffect, useState } from 'react'
import { ArrowLeft, ArrowRight, Check } from 'lucide-react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'

import { ErrorState, LoadingState } from '../components/Feedback'
import {
  createApplication,
  getApplication,
  getCatalogCourses,
  getCatalogUniversities,
  updateApplication,
} from '../services/applicationService'
import { getStudents } from '../services/studentService'

const initialValues = {
  student: '',
  university: '',
  course: '',
  application_number: '',
  intake: '',
  application_status: 'draft',
  submission_method: '',
  external_reference: '',
  notes: '',
}

function formatCourseIntake(course) {
  if (!course) return ''
  if (course.intake && String(course.intake).trim()) return String(course.intake).trim()
  if (!course.application_start_date) return ''
  const parsed = new Date(`${course.application_start_date}T00:00:00`)
  if (Number.isNaN(parsed.getTime())) return ''
  return parsed.toLocaleDateString('en-US', { month: 'long', year: 'numeric' })
}

const statusLabels = {
  draft: 'Draft',
  ready: 'Ready for submission',
  submitted: 'Submitted',
  more_info: 'More information required',
}

function isCourseClosed(course) {
  if (!course) return false
  if (Number(course.seat_available) <= 0) return true
  const todayIso = new Date().toISOString().slice(0, 10)
  if (course.application_start_date && course.application_start_date > todayIso) return true
  return Boolean(course.application_end_date && course.application_end_date < todayIso)
}

export default function ApplicationFormPage() {
  const { id } = useParams()
  const [searchParams] = useSearchParams()
  const isEdit = Boolean(id)
  const navigate = useNavigate()

  const preselectedUniversity = searchParams.get('university') || ''
  const preselectedCourse = searchParams.get('course') || ''
  const preselectedIntake = searchParams.get('intake') || ''

  const [step, setStep] = useState(0)
  const [values, setValues] = useState(initialValues)
  const [students, setStudents] = useState([])
  const [universities, setUniversities] = useState([])
  const [courses, setCourses] = useState([])
  const [loading, setLoading] = useState(true)
  const [loadingCourses, setLoadingCourses] = useState(false)
  const [loadError, setLoadError] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [existingAppId, setExistingAppId] = useState(null)

  useEffect(() => {
    let active = true
    async function loadInitial() {
      setLoading(true)
      setLoadError('')
      try {
        const [studentList, uniList, existing] = await Promise.all([
          getStudents(),
          getCatalogUniversities(),
          isEdit ? getApplication(id) : Promise.resolve(null),
        ])
        if (!active) return
        setStudents(studentList)
        setUniversities(uniList)

        if (existing) {
          setValues({
            student: String(existing.student || ''),
            university: String(existing.university || ''),
            course: String(existing.course || ''),
            application_number: existing.application_number || '',
            intake: existing.intake || '',
            application_status: existing.application_status || 'draft',
            submission_method: existing.submission_method || '',
            external_reference: existing.external_reference || '',
            notes: existing.notes || '',
          })
          if (existing.university) {
            const courseList = await getCatalogCourses(existing.university)
            if (active) setCourses(courseList)
          }
        } else {
          setValues((current) => ({
            ...current,
            university: preselectedUniversity,
            course: preselectedCourse,
            intake: preselectedIntake || current.intake,
          }))
          if (preselectedUniversity) {
            const courseList = await getCatalogCourses(preselectedUniversity)
            if (active) {
              setCourses(courseList)
              if (preselectedCourse) {
                const matched = courseList.find(
                  (c) => String(c.course_id) === String(preselectedCourse),
                )
                const autoIntake = formatCourseIntake(matched)
                if (autoIntake) {
                  setValues((current) => ({ ...current, intake: autoIntake }))
                }
              }
            }
          }
        }
      } catch (requestError) {
        if (active) setLoadError(requestError.message)
      } finally {
        if (active) setLoading(false)
      }
    }
    loadInitial()
    return () => {
      active = false
    }
  }, [id, isEdit, preselectedUniversity, preselectedCourse, preselectedIntake])

  async function handleUniversityChange(event) {
    const nextUniversity = event.target.value
    setValues((current) => ({ ...current, university: nextUniversity, course: '', intake: '' }))
    setCourses([])
    if (!nextUniversity) return
    setLoadingCourses(true)
    try {
      setCourses(await getCatalogCourses(nextUniversity))
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setLoadingCourses(false)
    }
  }

  function handleCourseChange(event) {
    const nextCourseId = event.target.value
    const matchedCourse = courses.find((c) => String(c.course_id) === String(nextCourseId))
    const autoIntake = formatCourseIntake(matchedCourse)
    setValues((current) => ({
      ...current,
      course: nextCourseId,
      intake: autoIntake || current.intake,
    }))
  }

  function change(event) {
    setValues((current) => ({ ...current, [event.target.name]: event.target.value }))
  }

  function validateStep() {
    if (!values.student) {
      setError('Please select a student.')
      return false
    }
    if (!values.university) {
      setError('Please select a university.')
      return false
    }
    if (!values.course) {
      setError('Please select a course.')
      return false
    }
    if (!values.intake.trim()) {
      setError('Please enter an intake.')
      return false
    }
    if (!isEdit && isCourseClosed(selectedCourse)) {
      setError('Selected course is full or past its application deadline.')
      return false
    }
    if (
      !isEdit &&
      selectedCourse?.applied_intakes?.some(
        (existingIntake) => existingIntake.trim().toLowerCase() === values.intake.trim().toLowerCase(),
      )
    ) {
      setError(`You already have an application for ${selectedCourse.course_name} (${values.intake.trim()}).`)
      return false
    }
    return true
  }

  async function saveApplication() {
    setSaving(true)
    setError('')
    setExistingAppId(null)
    const payload = {
      university: Number(values.university),
      course: Number(values.course),
      intake: values.intake.trim(),
      notes: values.notes,
    }
    if (!isEdit) {
      payload.application_status = 'draft'
    } else {
      payload.submission_method = values.submission_method
      payload.external_reference = values.external_reference
    }
    if (values.student) {
      payload.student = Number(values.student)
    }
    try {
      const saved = isEdit
        ? await updateApplication(id, payload)
        : await createApplication(payload)
      navigate(`/applications/${saved.id}`)
    } catch (requestError) {
      setError(requestError.message)
      const dupId = requestError.payload?.existing_application_id
      const resolvedDupId = Array.isArray(dupId) ? dupId[0] : dupId
      if (resolvedDupId) setExistingAppId(resolvedDupId)
    } finally {
      setSaving(false)
    }
  }

  async function submit(event) {
    event.preventDefault()
    setError('')
    if (step === 0) {
      if (!validateStep()) return
      setStep(1)
      return
    }
    await saveApplication()
  }

  if (loading) return <LoadingState label="Loading application form…" />
  if (loadError) return <ErrorState message={loadError} />

  const selectedStudent = students.find((s) => String(s.id) === String(values.student))
  const selectedUniversity = universities.find((u) => String(u.id) === String(values.university))
  const selectedCourse = courses.find((c) => String(c.course_id) === String(values.course))
  const reviewing = step === 1
  const isLockedAfterSubmit =
    isEdit && !['draft', 'ready', 'more_info'].includes(values.application_status)

  return (
    <div className="page-stack form-container">
      <Link className="back-link" to={isEdit ? `/applications/${id}` : '/applications'}>
        <ArrowLeft size={16} /> Back
      </Link>
      <section className="page-heading">
        <div>
          <p className="eyebrow">APPLICATION MANAGEMENT</p>
          <h1>{isEdit ? 'Edit application' : 'New application'}</h1>
          <p className="muted-copy">
            Select a university, course, and intake. Your Application ID is generated automatically.
          </p>
        </div>
        <span className="step-count">Step {step + 1} of 2</span>
      </section>

      <div className="step-progress"><span style={{ width: reviewing ? '100%' : '50%' }} /></div>

      <form className="panel student-form" noValidate onSubmit={submit}>
        <div className="form-section-heading">
          <span className="step-number">{reviewing ? '02' : '01'}</span>
          <div>
            <h2>{reviewing ? 'Review application details' : 'Application details'}</h2>
            <p>
              {reviewing
                ? 'Verify everything below before saving this application.'
                : 'Choose the applicant, university, course, and intake.'}
            </p>
          </div>
        </div>

        {error && (
          <div className="inline-error" role="alert">
            <span>{error}</span>
            {existingAppId && (
              <div style={{ marginTop: '6px' }}>
                <Link className="secondary-button compact-button" to={`/applications/${existingAppId}`}>
                  Open existing application
                </Link>
              </div>
            )}
          </div>
        )}

        {isLockedAfterSubmit && (
          <div className="feedback-card" role="status">
            <span>
              Core fields (student, university, course, intake, status) are locked after submission. You can still update tracking details or notes.
            </span>
          </div>
        )}

        {!reviewing ? (
          <div className="form-grid">
            <label className="form-field" htmlFor="student">
              <span>Student <b>*</b></span>
              <select
                id="student"
                name="student"
                disabled={isLockedAfterSubmit}
                onChange={change}
                required
                value={values.student}
              >
                <option value="">Choose student</option>
                {students.map((student) => (
                  <option key={student.id} value={student.id}>
                    {[student.first_name, student.last_name].filter(Boolean).join(' ')} (#{student.id})
                  </option>
                ))}
              </select>
            </label>

            <label className="form-field" htmlFor="university">
              <span>University <b>*</b></span>
              <select
                id="university"
                name="university"
                disabled={isLockedAfterSubmit}
                onChange={handleUniversityChange}
                required
                value={values.university}
              >
                <option value="">Choose university</option>
                {universities.map((uni) => (
                  <option key={uni.id} value={uni.id}>
                    {uni.name}{uni.city || uni.country ? ` (${[uni.city, uni.country].filter(Boolean).join(', ')})` : ''}
                  </option>
                ))}
              </select>
            </label>

            <label className="form-field" htmlFor="course">
              <span>Course <b>*</b></span>
              <select
                id="course"
                name="course"
                disabled={isLockedAfterSubmit || !values.university || loadingCourses}
                onChange={handleCourseChange}
                required
                value={values.course}
              >
                <option value="">
                  {!values.university
                    ? 'Select a university first'
                    : loadingCourses
                      ? 'Loading courses…'
                      : courses.length
                        ? 'Choose course'
                        : 'No active courses for this university'}
                </option>
                {courses.map((course) => {
                  const closed = isCourseClosed(course)
                  const isCurrent = String(course.course_id) === String(values.course)
                  return (
                    <option key={course.course_id} value={course.course_id} disabled={closed && !isCurrent}>
                      {course.course_name} — {course.department_name} ({closed ? 'Full / Closed' : `${course.seat_available} seats`})
                    </option>
                  )
                })}
              </select>
            </label>

            <label className="form-field" htmlFor="intake">
              <span>Intake (automatic from course) <b>*</b></span>
              <input
                id="intake"
                name="intake"
                readOnly
                placeholder="Select a course to auto-fill intake"
                value={values.intake}
              />
            </label>

            {selectedCourse && (
              <div className="course-preview-strip field-wide">
                <div>
                  <span>Department</span>
                  <strong>{selectedCourse.department_name || '—'}</strong>
                </div>
                <div>
                  <span>Seats Available</span>
                  <strong>{selectedCourse.seat_available ?? '—'}</strong>
                </div>
                <div>
                  <span>Application Window</span>
                  <strong>
                    {selectedCourse.application_start_date} → {selectedCourse.application_end_date}
                  </strong>
                </div>
              </div>
            )}

            {isEdit && values.application_number && (
              <label className="form-field" htmlFor="application_number">
                <span>Application ID (auto-generated)</span>
                <input
                  id="application_number"
                  disabled
                  readOnly
                  value={values.application_number}
                />
              </label>
            )}

            <label className="form-field" htmlFor="application_status">
              <span>Status</span>
              <input
                id="application_status"
                disabled
                readOnly
                value={statusLabels[values.application_status] || values.application_status}
              />
            </label>

            {isEdit && (
              <>
                <label className="form-field" htmlFor="submission_method">
                  <span>Submission method</span>
                  <select
                    id="submission_method"
                    name="submission_method"
                    onChange={change}
                    value={values.submission_method}
                  >
                    <option value="">Choose method</option>
                    <option value="PORTAL">University Portal</option>
                    <option value="EMAIL">Email</option>
                    <option value="AGENT_PORTAL">Agent Portal</option>
                    <option value="DIRECT">Direct</option>
                    <option value="OTHER">Other</option>
                  </select>
                </label>

                <label className="form-field field-wide" htmlFor="external_reference">
                  <span>External university reference</span>
                  <input
                    id="external_reference"
                    name="external_reference"
                    onChange={change}
                    placeholder="Reference number issued by university"
                    value={values.external_reference}
                  />
                </label>
              </>
            )}

            <label className="form-field field-wide" htmlFor="notes">
              <span>Notes</span>
              <textarea id="notes" name="notes" onChange={change} rows="3" value={values.notes} />
            </label>
          </div>
        ) : (
          <div className="review-grid">
            {[
              [
                'Applicant',
                selectedStudent
                  ? `${[selectedStudent.first_name, selectedStudent.last_name].filter(Boolean).join(' ')} (#${selectedStudent.id})`
                  : values.student,
              ],
              ['Application ID', isEdit && values.application_number ? values.application_number : 'Auto-generated on save'],
              ['University', selectedUniversity?.name || values.university],
              ['Department', selectedCourse?.department_name || '—'],
              ['Course', selectedCourse ? `${selectedCourse.course_name} (${selectedCourse.seat_available} seats)` : values.course],
              ['Course deadline', selectedCourse ? `${selectedCourse.application_start_date} → ${selectedCourse.application_end_date}` : '—'],
              ['Intake', values.intake],
              ['Status', statusLabels[values.application_status] || values.application_status],
              ...(isEdit
                ? [
                      ['Submission method', values.submission_method || '—'],
                      ['External reference', values.external_reference || '—'],
                    ]
                  : []),
              ['Notes', values.notes || '—'],
            ].map(([label, value]) => (
              <div className="review-item" key={label}>
                <span>{label}</span>
                <strong>{value}</strong>
              </div>
            ))}
          </div>
        )}

        <div className="form-actions">
          {reviewing ? (
            <button
              className="secondary-button"
              onClick={() => {
                setError('')
                setStep(0)
              }}
              type="button"
            >
              <ArrowLeft size={16} /> Back to edit
            </button>
          ) : (
            <Link className="secondary-button" to={isEdit ? `/applications/${id}` : '/applications'}>
              Cancel
            </Link>
          )}

          <button className="primary-button" disabled={saving} type="submit">
            {reviewing ? (
              <>
                {saving ? 'Saving…' : isEdit ? 'Save changes' : 'Confirm & Save Application'}{' '}
                <Check size={17} />
              </>
            ) : (
              <>
                Review application <ArrowRight size={17} />
              </>
            )}
          </button>
        </div>
      </form>
    </div>
  )
}