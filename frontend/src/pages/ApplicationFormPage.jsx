import { useEffect, useState } from 'react'
import { ArrowLeft, Check } from 'lucide-react'
import { Link, useNavigate, useParams } from 'react-router-dom'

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
  submission_date: '',
  external_reference: '',
  notes: '',
}

const intakeOptions = [
  'September 2026',
  'January 2027',
  'May 2027',
  'September 2027',
]

export default function ApplicationFormPage() {
  const { id } = useParams()
  const isEdit = Boolean(id)
  const navigate = useNavigate()

  const [values, setValues] = useState(initialValues)
  const [students, setStudents] = useState([])
  const [universities, setUniversities] = useState([])
  const [courses, setCourses] = useState([])
  const [loading, setLoading] = useState(true)
  const [loadingCourses, setLoadingCourses] = useState(false)
  const [loadError, setLoadError] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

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
            submission_date: existing.submission_date || '',
            external_reference: existing.external_reference || '',
            notes: existing.notes || '',
          })
          if (existing.university) {
            const courseList = await getCatalogCourses(existing.university)
            if (active) setCourses(courseList)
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
  }, [id, isEdit])

  async function handleUniversityChange(event) {
    const nextUniversity = event.target.value
    setValues((current) => ({ ...current, university: nextUniversity, course: '' }))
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

  function change(event) {
    setValues((current) => ({ ...current, [event.target.name]: event.target.value }))
  }

  async function submit(event) {
    event.preventDefault()
    setSaving(true)
    setError('')
    const payload = {
      student: Number(values.student),
      university: Number(values.university),
      course: Number(values.course),
      intake: values.intake.trim(),
      application_status: values.application_status,
      submission_method: values.submission_method,
      submission_date: values.submission_date || null,
      external_reference: values.external_reference,
      notes: values.notes,
    }
    if (values.application_number.trim()) {
      payload.application_number = values.application_number.trim()
    }
    try {
      const saved = isEdit
        ? await updateApplication(id, payload)
        : await createApplication(payload)
      navigate(`/applications/${saved.id}`)
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setSaving(false)
    }
  }

  if (loading) return <LoadingState label="Loading application form…" />
  if (loadError) return <ErrorState message={loadError} />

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
            Select a student, university, and course. Leave application number blank to auto-generate.
          </p>
        </div>
      </section>

      <form className="panel student-form" onSubmit={submit}>
        {error && <div className="inline-error" role="alert">{error}</div>}
        <div className="form-grid">
          <label className="form-field" htmlFor="student">
            <span>Student *</span>
            <select id="student" name="student" onChange={change} required value={values.student}>
              <option value="">Choose student</option>
              {students.map((student) => (
                <option key={student.id} value={student.id}>
                  {[student.first_name, student.last_name].filter(Boolean).join(' ')} (#{student.id})
                </option>
              ))}
            </select>
          </label>

          <label className="form-field" htmlFor="university">
            <span>University *</span>
            <select
              id="university"
              name="university"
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
            <span>Course *</span>
            <select
              id="course"
              name="course"
              disabled={!values.university || loadingCourses}
              onChange={change}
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
              {courses.map((course) => (
                <option key={course.course_id} value={course.course_id}>
                  {course.course_name} — {course.department_name} ({course.seat_available} seats)
                </option>
              ))}
            </select>
          </label>

          <label className="form-field" htmlFor="intake">
            <span>Intake *</span>
            <input
              id="intake"
              list="intake-suggestions"
              name="intake"
              onChange={change}
              placeholder="e.g. September 2026"
              required
              value={values.intake}
            />
            <datalist id="intake-suggestions">
              {intakeOptions.map((option) => (
                <option key={option} value={option} />
              ))}
            </datalist>
          </label>

          <label className="form-field" htmlFor="application_number">
            <span>Application number (optional)</span>
            <input
              id="application_number"
              name="application_number"
              onChange={change}
              placeholder="Auto-generated if blank"
              value={values.application_number}
            />
          </label>

          <label className="form-field" htmlFor="application_status">
            <span>Status</span>
            <select
              id="application_status"
              name="application_status"
              onChange={change}
              value={values.application_status}
            >
              <option value="draft">Draft</option>
              <option value="ready">Ready for submission</option>
              <option value="submitted">Submitted</option>
              <option value="under_review">Under review</option>
              <option value="more_info">More information required</option>
              <option value="accepted">Accepted</option>
              <option value="rejected">Rejected</option>
            </select>
          </label>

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

          <label className="form-field" htmlFor="submission_date">
            <span>Submission date</span>
            <input
              id="submission_date"
              name="submission_date"
              onChange={change}
              type="date"
              value={values.submission_date}
            />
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

          <label className="form-field field-wide" htmlFor="notes">
            <span>Notes</span>
            <textarea id="notes" name="notes" onChange={change} rows="3" value={values.notes} />
          </label>
        </div>

        <div className="form-actions">
          <Link className="secondary-button" to={isEdit ? `/applications/${id}` : '/applications'}>
            Cancel
          </Link>
          <button className="primary-button" disabled={saving} type="submit">
            {saving ? 'Saving…' : isEdit ? 'Save changes' : 'Create application'} <Check size={17} />
          </button>
        </div>
      </form>
    </div>
  )
}
