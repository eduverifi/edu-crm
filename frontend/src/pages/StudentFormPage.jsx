import { useCallback, useEffect, useMemo, useState } from 'react'
import { ArrowLeft, ArrowRight, Check } from 'lucide-react'
import { Link, useNavigate, useParams } from 'react-router-dom'

import { ErrorState, LoadingState } from '../components/Feedback'
import { countryOptions } from '../constants/countries'
import { useAuth } from '../context/useAuth'
import {
  createStudent,
  getMyProfile,
  getStudent,
  updateStudent,
} from '../services/studentService'

const profileSteps = [
  {
    title: 'Personal information',
    fields: [
      ['title', 'Title', 'select', false, [
        ['', 'Choose title'], ['Mr', 'Mr'], ['Mrs', 'Mrs'], ['Ms', 'Ms'], ['Miss', 'Miss'], ['Dr', 'Dr'], ['Prof', 'Prof'], ['Other', 'Other'],
      ]],
      ['first_name', 'First name', 'text', true],
      ['middle_name', 'Middle name', 'text'],
      ['last_name', 'Last name', 'text', true],
      ['date_of_birth', 'Date of birth', 'date', true],
      ['gender', 'Gender', 'select', true, [
        ['', 'Choose gender'], ['Male', 'Male'], ['Female', 'Female'], ['Other', 'Other'],
      ]],
      ['nationality', 'Nationality', 'text', true],
      ['country_of_birth', 'Country of birth', 'select', false, countryOptions],
      ['place_of_birth', 'Place of birth', 'text'],
    ],
  },
  {
    title: 'Contact information',
    fields: [
      ['email_address', 'Email address', 'email', true],
      ['mobile_number', 'Mobile number', 'tel', true],
      ['telephone_number', 'Telephone number', 'tel'],
      ['preferred_contact_method', 'Preferred contact method', 'select', false, [
        ['', 'Choose a method'], ['EMAIL', 'Email'], ['PHONE', 'Phone'], ['SMS', 'SMS'],
      ]],
      ['correspondence_address', 'Correspondence address', 'textarea', true],
      ['city', 'City', 'text', true],
      ['state', 'State / province', 'text'],
      ['postcode', 'Postcode', 'text'],
      ['country', 'Country', 'select', true, countryOptions],
      ['permanent_home_address', 'Permanent home address', 'textarea'],
      ['emergency_contact_name', 'Emergency contact name', 'text'],
      ['emergency_contact_relationship', 'Relationship', 'text'],
      ['emergency_contact_phone_number', 'Emergency contact phone', 'tel'],
    ],
  },
  {
    title: 'Citizenship & visa',
    fields: [
      ['applicant_type', 'Applicant classification', 'select', true, [
        ['', 'Choose classification'], ['DOMESTIC', 'Domestic'], ['INTERNATIONAL', 'International'],
      ]],
      ['citizenship_status', 'Citizenship status', 'text'],
      ['country_of_citizenship', 'Country of citizenship', 'select', true, countryOptions],
      ['country_of_current_residence', 'Current country of residence', 'select', true, countryOptions],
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
const blankValues = Object.fromEntries(profileSteps.flatMap((step) => step.fields.map(([name]) => [name, ''])))
const totalSteps = profileSteps.length

function Field({ definition, value, onChange }) {
  const [name, label, type, required, options] = definition
  const common = {
    id: name,
    name,
    onChange,
    required: Boolean(required),
    value: value ?? '',
  }

  const selectOptions =
    type === 'select' && common.value && !options.some(([optionValue]) => optionValue === common.value)
      ? [...options, [common.value, common.value]]
      : options

  return (
    <label className={`form-field ${type === 'textarea' ? 'field-wide' : ''}`} htmlFor={name}>
      <span>{label}{required && <b aria-hidden="true"> *</b>}</span>
      {type === 'textarea' ? (
        <textarea {...common} rows="3" />
      ) : type === 'select' ? (
        <select {...common}>
          {selectOptions.map(([optionValue, optionLabel]) => (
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
  const { role } = useAuth()
  const navigate = useNavigate()
  const isStudentSelf = role === 'STUDENT' && !id
  const editing = Boolean(id) || isStudentSelf
  const [resolvedStudentId, setResolvedStudentId] = useState(id || null)
  const [values, setValues] = useState(() => ({ ...blankValues }))
  const [step, setStep] = useState(0)
  const [loading, setLoading] = useState(editing)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  const load = useCallback(async () => {
    if (!editing) return
    setLoading(true)
    setError('')
    try {
      const student = isStudentSelf ? await getMyProfile() : await getStudent(id)
      setResolvedStudentId(student.id)
      setValues((current) => ({
        ...current,
        ...student,
        has_taken_english_test: student.has_taken_english_test == null
          ? ''
          : String(student.has_taken_english_test),
      }))
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setLoading(false)
    }
  }, [editing, id, isStudentSelf])

  useEffect(() => {
    load()
  }, [load])

  const isLastStep = step === totalSteps - 1
  const progress = useMemo(() => `${((step + 1) / totalSteps) * 100}%`, [step])
  const currentProfileStep = profileSteps[step]

  function changeField(event) {
    setValues((current) => ({ ...current, [event.target.name]: event.target.value }))
  }

  function validateCurrentStep() {
    if (!currentProfileStep) return true
    for (const [name, label, , required] of currentProfileStep.fields) {
      if (required && !String(values[name] ?? '').trim()) {
        setError(`${label} is required.`)
        return false
      }
    }
    return true
  }

  async function saveProfile() {
    setSaving(true)
    setError('')
    const studentId = resolvedStudentId || id
    try {
      const payload = { ...values }
      for (const field of dateFields) payload[field] = payload[field] || null
      if (payload.has_taken_english_test === '') payload.has_taken_english_test = null
      else if (payload.has_taken_english_test !== undefined) {
        payload.has_taken_english_test = payload.has_taken_english_test === 'true'
      }
      delete payload.id
      delete payload.user
      delete payload.linked_agencies
      delete payload.has_linked_agency
      delete payload.has_primary_identity
      delete payload.profile_checklist
      delete payload.created_at
      delete payload.updated_at

      const student = editing
        ? await updateStudent(studentId, payload)
        : await createStudent(payload)
      navigate(isStudentSelf ? '/profile' : `/students/${student.id}`)
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setSaving(false)
    }
  }

  async function submit(event) {
    event.preventDefault()
    setError('')
    if (!validateCurrentStep()) return
    if (!isLastStep) {
      setStep((current) => current + 1)
      return
    }
    await saveProfile()
  }

  if (loading) return <LoadingState label="Loading student record…" />
  if (error && editing && !values.first_name) return <ErrorState message={error} onRetry={load} />

  return (
    <div className="page-stack form-page">
      <Link className="back-link" to={isStudentSelf ? '/profile' : editing ? `/students/${id}` : '/students'}>
        <ArrowLeft size={16} /> Back
      </Link>
      <section className="page-heading">
        <div>
          <p className="eyebrow">STUDENT MANAGEMENT</p>
          <h1>{editing ? 'Edit student profile' : 'Register a student'}</h1>
          <p className="muted-copy">Complete the student profile across personal, contact, and citizenship details.</p>
        </div>
        <span className="step-count">Step {step + 1} of {totalSteps}</span>
      </section>

      <div className="step-progress"><span style={{ width: progress }} /></div>
      <form className="panel student-form" onSubmit={submit}>
        <div className="form-section-heading">
          <span className="step-number">{String(step + 1).padStart(2, '0')}</span>
          <div>
            <h2>{currentProfileStep?.title}</h2>
            <p>Fields marked with * are required. Optional fields may be left blank.</p>
          </div>
        </div>

        {error && <div className="inline-error" role="alert">{error}</div>}

        <div className="form-grid">
          {currentProfileStep?.fields.map((definition) => (
            <Field
              definition={definition}
              key={definition[0]}
              onChange={changeField}
              value={values[definition[0]]}
            />
          ))}
        </div>

        <div className="form-actions">
          <button
            className="secondary-button"
            disabled={step === 0 || saving}
            onClick={() => {
              setError('')
              setStep((current) => current - 1)
            }}
            type="button"
          >
            <ArrowLeft size={16} /> Previous
          </button>
          <button className="primary-button" disabled={saving} type="submit">
            {saving ? 'Saving…' : isLastStep ? (editing ? 'Save changes' : 'Create profile') : 'Continue'}
            {isLastStep ? <Check size={17} /> : <ArrowRight size={17} />}
          </button>
        </div>
      </form>
    </div>
  )
}
