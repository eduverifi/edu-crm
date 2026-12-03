import { useState } from 'react'
import { ArrowLeft, Check } from 'lucide-react'
import { Link, useNavigate } from 'react-router-dom'

import { createApplication } from '../services/applicationService'

const initialValues = {
  application_number: '',
  intake: '',
  student_id: '',
  university_id: '',
  course_id: '',
  application_status: 'draft',
  submission_date: '',
  external_reference: '',
  notes: '',
}

export default function ApplicationFormPage() {
  const [values, setValues] = useState(initialValues)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const navigate = useNavigate()

  function change(event) {
    setValues((current) => ({ ...current, [event.target.name]: event.target.value }))
  }

  async function submit(event) {
    event.preventDefault()
    setSaving(true)
    setError('')
    const payload = {
      ...values,
      student_id: values.student_id ? Number(values.student_id) : null,
      university_id: values.university_id ? Number(values.university_id) : null,
      course_id: values.course_id ? Number(values.course_id) : null,
      submission_date: values.submission_date || null,
    }
    try {
      const application = await createApplication(payload)
      navigate(`/applications/${application.id}`)
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="page-stack form-page">
      <Link className="back-link" to="/applications"><ArrowLeft size={16} /> Back to applications</Link>
      <section className="page-heading">
        <div>
          <p className="eyebrow">APPLICATION MANAGEMENT</p>
          <h1>New application</h1>
          <p className="muted-copy">University and course names are not available in the current API; enter their IDs if known.</p>
        </div>
      </section>
      <form className="panel student-form" onSubmit={submit}>
        {error && <div className="inline-error" role="alert">{error}</div>}
        <div className="form-grid">
          <label className="form-field" htmlFor="application_number">
            <span>Application number *</span>
            <input id="application_number" name="application_number" onChange={change} required value={values.application_number} />
          </label>
          <label className="form-field" htmlFor="intake">
            <span>Intake *</span>
            <input id="intake" name="intake" onChange={change} required value={values.intake} placeholder="e.g. September 2026" />
          </label>
          <label className="form-field" htmlFor="student_id">
            <span>Student ID</span>
            <input id="student_id" min="1" name="student_id" onChange={change} type="number" value={values.student_id} />
          </label>
          <label className="form-field" htmlFor="university_id">
            <span>University ID</span>
            <input id="university_id" min="1" name="university_id" onChange={change} type="number" value={values.university_id} />
          </label>
          <label className="form-field" htmlFor="course_id">
            <span>Course ID</span>
            <input id="course_id" min="1" name="course_id" onChange={change} type="number" value={values.course_id} />
          </label>
          <label className="form-field" htmlFor="application_status">
            <span>Status</span>
            <select id="application_status" name="application_status" onChange={change} value={values.application_status}>
              <option value="draft">Draft</option>
              <option value="ready">Ready for submission</option>
              <option value="submitted">Submitted</option>
              <option value="under_review">Under review</option>
              <option value="more_info">More information required</option>
              <option value="accepted">Accepted</option>
              <option value="rejected">Rejected</option>
            </select>
          </label>
          <label className="form-field" htmlFor="submission_date">
            <span>Submission date</span>
            <input id="submission_date" name="submission_date" onChange={change} type="date" value={values.submission_date} />
          </label>
          <label className="form-field" htmlFor="external_reference">
            <span>External reference</span>
            <input id="external_reference" name="external_reference" onChange={change} value={values.external_reference} />
          </label>
          <label className="form-field field-wide" htmlFor="notes">
            <span>Notes</span>
            <textarea id="notes" name="notes" onChange={change} rows="4" value={values.notes} />
          </label>
        </div>
        <div className="form-actions">
          <Link className="secondary-button" to="/applications">Cancel</Link>
          <button className="primary-button" disabled={saving} type="submit">
            {saving ? 'Saving…' : 'Create application'} <Check size={17} />
          </button>
        </div>
      </form>
    </div>
  )
}
