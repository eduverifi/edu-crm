import { useCallback, useEffect, useMemo, useState } from 'react'
import { ArrowLeft, ArrowRight, Check } from 'lucide-react'
import { Link, useNavigate, useParams } from 'react-router-dom'

import { ErrorState, LoadingState } from '../components/Feedback'
import { createStudent, getStudent, updateStudent } from '../services/studentService'

const steps = [
  {
    title: 'Personal information',
    fields: [
      ['title', 'Title', 'text'],
      ['first_name', 'First name', 'text', true],
      ['middle_name', 'Middle name', 'text'],
      ['last_name', 'Last name', 'text'],
      ['date_of_birth', 'Date of birth', 'date'],
      ['gender', 'Gender', 'text'],
      ['nationality', 'Nationality', 'text'],
      ['country_of_birth', 'Country of birth', 'text'],
      ['place_of_birth', 'Place of birth', 'text'],
    ],
  },
  {
    title: 'Contact information',
    fields: [
      ['email_address', 'Email address', 'email'],
      ['mobile_number', 'Mobile number', 'tel'],
      ['telephone_number', 'Telephone number', 'tel'],
      ['preferred_contact_method', 'Preferred contact method', 'select', false, [
        ['', 'Choose a method'], ['EMAIL', 'Email'], ['PHONE', 'Phone'], ['SMS', 'SMS'],
      ]],
      ['correspondence_address', 'Correspondence address', 'textarea'],
      ['city', 'City', 'text'],
      ['state', 'State / province', 'text'],
      ['postcode', 'Postcode', 'text'],
      ['country', 'Country', 'text'],
      ['permanent_home_address', 'Permanent home address', 'textarea'],
      ['emergency_contact_name', 'Emergency contact name', 'text'],
      ['emergency_contact_relationship', 'Relationship', 'text'],
      ['emergency_contact_phone_number', 'Emergency contact phone', 'tel'],
    ],
  },
  {
    title: 'Citizenship & visa',
    fields: [
      ['applicant_type', 'Applicant classification', 'select', false, [
        ['', 'Choose classification'], ['DOMESTIC', 'Domestic'], ['INTERNATIONAL', 'International'],
      ]],
      ['citizenship_status', 'Citizenship status', 'text'],
      ['country_of_citizenship', 'Country of citizenship', 'text'],
      ['country_of_current_residence', 'Current country of residence', 'text'],
      ['current_visa_type', 'Current visa type', 'text'],
      ['visa_grant_number', 'Visa grant number', 'text'],
      ['visa_expiry_date', 'Visa expiry date', 'date'],
      ['has_taken_english_test', 'Has taken an English test?', 'select', false, [
        ['', 'Not specified'], ['true', 'Yes'], ['false', 'No'],
      ]],
    ],
  },
]

const dateFields = new Set(['date_of_birth', 'visa_expiry_date'])
const blankValues = Object.fromEntries(steps.flatMap((step) => step.fields.map(([name]) => [name, ''])))
const totalSteps = steps.length + 1

function Field({ definition, value, onChange }) {
  const [name, label, type, required, options] = definition
  const common = {
    id: name,
    name,
    onChange,
    required: Boolean(required),
    value: value ?? '',
  }

  return (
    <label className={`form-field ${type === 'textarea' ? 'field-wide' : ''}`} htmlFor={name}>
      <span>{label}{required && <b aria-hidden="true"> *</b>}</span>
      {type === 'textarea' ? (
        <textarea {...common} rows="3" />
      ) : type === 'select' ? (
        <select {...common}>
          {options.map(([optionValue, optionLabel]) => (
            <option key={optionValue} value={optionValue}>{optionLabel}</option>
          ))}
        </select>
      ) : (
        <input {...common} type={type} />
      )}
    </label>
  )
}

export default function StudentFormPage() {
  const { id } = useParams()
  const navigate = useNavigate()
  const editing = Boolean(id)
  const [values, setValues] = useState(blankValues)
  const [step, setStep] = useState(0)
  const [loading, setLoading] = useState(editing)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  const load = useCallback(async () => {
    if (!editing) return
    setLoading(true)
    setError('')
    try {
      const student = await getStudent(id)
      setValues((current) => ({
        ...current,
        ...student,
        has_taken_english_test:
          student.has_taken_english_test == null
            ? ''
            : String(student.has_taken_english_test),
      }))
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setLoading(false)
    }
  }, [editing, id])

  useEffect(() => {
    load()
  }, [load])

  const currentStep = steps[step]
  const reviewing = step === steps.length
  const progress = useMemo(() => `${((step + 1) / totalSteps) * 100}%`, [step])

  function changeField(event) {
    setValues((current) => ({ ...current, [event.target.name]: event.target.value }))
  }

  async function submit(event) {
    event.preventDefault()
    setError('')
    if (step < steps.length) {
      if (step === 0 && !values.first_name.trim()) {
        setError('First name is required.')
        return
      }
      setStep((current) => current + 1)
      return
    }

    setSaving(true)
    const payload = { ...values }
    for (const field of dateFields) payload[field] = payload[field] || null
    if (payload.has_taken_english_test === '') payload.has_taken_english_test = null
    else if (payload.has_taken_english_test !== undefined) {
      payload.has_taken_english_test = payload.has_taken_english_test === 'true'
    }
    delete payload.id
    delete payload.user
    delete payload.created_at
    delete payload.updated_at

    try {
      const student = editing
        ? await updateStudent(id, payload)
        : await createStudent(payload)
      navigate(`/students/${student.id}`)
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setSaving(false)
    }
  }

  if (loading) return <LoadingState label="Loading student record…" />
  if (error && editing && !values.first_name) return <ErrorState message={error} onRetry={load} />

  return (
    <div className="page-stack form-page">
      <Link className="back-link" to={editing ? `/students/${id}` : '/students'}>
        <ArrowLeft size={16} /> Back
      </Link>
      <section className="page-heading">
        <div>
          <p className="eyebrow">STUDENT MANAGEMENT</p>
          <h1>{editing ? 'Edit student profile' : 'Register a student'}</h1>
          <p className="muted-copy">Profile details are saved to the Student API. Related records are managed separately.</p>
        </div>
        <span className="step-count">Step {step + 1} of {totalSteps}</span>
      </section>

      <div className="step-progress"><span style={{ width: progress }} /></div>
      <form className="panel student-form" onSubmit={submit}>
        <div className="form-section-heading">
          <span className="step-number">{String(step + 1).padStart(2, '0')}</span>
          <div>
            <h2>{reviewing ? 'Review your information' : currentStep.title}</h2>
            <p>
              {reviewing
                ? 'Confirm the details before saving this student profile.'
                : 'Enter the information available. Optional fields may be left blank.'}
            </p>
          </div>
        </div>

        {error && <div className="inline-error" role="alert">{error}</div>}

        {!reviewing ? (
          <div className="form-grid">
            {currentStep.fields.map((definition) => (
              <Field
                definition={definition}
                key={definition[0]}
                onChange={changeField}
                value={values[definition[0]]}
              />
            ))}
          </div>
        ) : (
          <div className="review-grid">
            {steps.flatMap((section) => section.fields)
              .filter(([name]) => values[name])
              .map(([name, label]) => (
                <div className="review-item" key={name}>
                  <span>{label}</span>
                  <strong>{String(values[name])}</strong>
                </div>
              ))}
            {!Object.values(values).some(Boolean) && <p>No optional information added.</p>}
            <p className="full-span muted-copy">
              Identity documents, English test scores, education and work records
              are separate records and are not submitted by this profile form.
            </p>
          </div>
        )}

        <div className="form-actions">
          <button
            className="secondary-button"
            disabled={step === 0 || saving}
            onClick={() => setStep((current) => current - 1)}
            type="button"
          >
            <ArrowLeft size={16} /> Previous
          </button>
          <button className="primary-button" disabled={saving} type="submit">
            {saving ? 'Saving…' : reviewing ? (editing ? 'Save changes' : 'Create profile') : 'Continue'}
            {reviewing ? <Check size={17} /> : <ArrowRight size={17} />}
          </button>
        </div>
      </form>
    </div>
  )
}
