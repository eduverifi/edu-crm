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
import { useSyncedError } from '../utils/alertBus'

const citizenshipStatusOptions = [
  ['', 'Choose citizenship status'],
  ['Citizen', 'Citizen'],
  ['Permanent Resident', 'Permanent Resident'],
  ['Temporary Visa Holder', 'Temporary Visa Holder'],
  ['International / Overseas', 'International / Overseas'],
  ['Other', 'Other'],
]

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
      ['country_of_birth', 'Country', 'select', true, countryOptions],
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
      ['citizenship_status', 'Citizenship status', 'select', true, citizenshipStatusOptions],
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
const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const phoneRegex = /^\+?[\d\s().-]{7,25}$/
const emergencyFieldNames = new Set([
  'emergency_contact_name',
  'emergency_contact_relationship',
  'emergency_contact_phone_number',
])

function hasText(value) {
  return Boolean(String(value ?? '').trim())
}

function isValidPhone(value) {
  const cleaned = String(value ?? '').trim()
  if (!cleaned) return true
  const digits = cleaned.replace(/\D/g, '')
  return phoneRegex.test(cleaned) && digits.length >= 7 && digits.length <= 15
}

function getConditionalRequiredSet(values) {
  const required = new Set()
  if (
    hasText(values.emergency_contact_name) ||
    hasText(values.emergency_contact_relationship) ||
    hasText(values.emergency_contact_phone_number)
  ) {
    for (const field of emergencyFieldNames) required.add(field)
  }
  if (values.applicant_type === 'INTERNATIONAL') {
    required.add('has_taken_english_test')
  }
  if (
    values.citizenship_status === 'Temporary Visa Holder' ||
    hasText(values.current_visa_type) ||
    hasText(values.visa_grant_number) ||
    hasText(values.visa_expiry_date)
  ) {
    required.add('current_visa_type')
    required.add('visa_expiry_date')
  }
  return required
}

function validateStepFields(stepIndex, values) {
  const stepConfig = profileSteps[stepIndex]
  if (!stepConfig) return {}

  const conditionalRequired = getConditionalRequiredSet(values)
  const errors = {}

  for (const [name, label, , baseRequired] of stepConfig.fields) {
    const isRequired = Boolean(baseRequired) || conditionalRequired.has(name)
    if (isRequired && !hasText(values[name])) {
      if (emergencyFieldNames.has(name)) {
        errors[name] = `${label} is required when adding emergency contact details.`
      } else if (name === 'has_taken_english_test') {
        errors[name] = 'Please specify whether an international applicant has taken an English test.'
      } else if (name === 'current_visa_type' || name === 'visa_expiry_date') {
        errors[name] = `${label} is required when holding or entering a visa.`
      } else {
        errors[name] = `${label} is required.`
      }
    }
  }

  if (stepIndex === 0 && hasText(values.date_of_birth)) {
    const dob = new Date(`${values.date_of_birth}T00:00:00`)
    const today = new Date()
    today.setHours(0, 0, 0, 0)
    if (Number.isNaN(dob.getTime()) || dob.getFullYear() < 1900) {
      errors.date_of_birth = 'Enter a valid date of birth.'
    } else if (dob >= today) {
      errors.date_of_birth = 'Date of birth must be in the past.'
    }
  }

  if (stepIndex === 1) {
    if (hasText(values.email_address) && !emailRegex.test(String(values.email_address).trim())) {
      errors.email_address = 'Enter a valid email address.'
    }
    if (hasText(values.mobile_number) && !isValidPhone(values.mobile_number)) {
      errors.mobile_number = 'Enter a valid mobile number (7 to 15 digits).'
    }
    if (hasText(values.telephone_number) && !isValidPhone(values.telephone_number)) {
      errors.telephone_number = 'Enter a valid telephone number (7 to 15 digits).'
    }
    if (
      hasText(values.emergency_contact_phone_number) &&
      !isValidPhone(values.emergency_contact_phone_number)
    ) {
      errors.emergency_contact_phone_number = 'Enter a valid emergency contact phone number (7 to 15 digits).'
    }
  }

  if (stepIndex === 2 && hasText(values.visa_expiry_date) && hasText(values.date_of_birth)) {
    const expiry = new Date(`${values.visa_expiry_date}T00:00:00`)
    const dob = new Date(`${values.date_of_birth}T00:00:00`)
    if (!Number.isNaN(expiry.getTime()) && !Number.isNaN(dob.getTime()) && expiry <= dob) {
      errors.visa_expiry_date = 'Visa expiry date must be after date of birth.'
    }
  }

  return errors
}

function findStepForField(fieldName) {
  return profileSteps.findIndex((stepConfig) =>
    stepConfig.fields.some(([name]) => name === fieldName),
  )
}

function Field({ definition, isRequired, errorMessage, value, onChange }) {
  const [name, label, type, , options] = definition
  const common = {
    id: name,
    name,
    onChange,
    'aria-required': isRequired ? 'true' : undefined,
    'aria-invalid': errorMessage ? 'true' : undefined,
    value: value ?? '',
  }

  const selectOptions =
    type === 'select' && common.value && !options.some(([optionValue]) => optionValue === common.value)
      ? [...options, [common.value, common.value]]
      : options

  return (
    <label className={`form-field ${type === 'textarea' ? 'field-wide' : ''}`} htmlFor={name}>
      <span>{label}{isRequired && <b aria-hidden="true"> *</b>}</span>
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
      {errorMessage && <small className="course-field-error">{errorMessage}</small>}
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
  const [fieldErrors, setFieldErrors] = useState({})

  useSyncedError(error, { title: 'Profile validation error' })

  const load = useCallback(async () => {
    if (!editing) return
    setLoading(true)
    setError('')
    try {
      const student = isStudentSelf ? await getMyProfile() : await getStudent(id)
      setResolvedStudentId(student.id)
      const normalized = { ...blankValues }
      for (const key of Object.keys(blankValues)) {
        const raw = student[key]
        if (key === 'has_taken_english_test') {
          normalized[key] = raw == null ? '' : String(raw)
        } else {
          normalized[key] = raw ?? ''
        }
      }
      setValues(normalized)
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
  const conditionalRequired = useMemo(() => getConditionalRequiredSet(values), [values])

  function changeField(event) {
    const { name, value } = event.target
    setValues((current) => ({ ...current, [name]: value }))
    setFieldErrors((current) => {
      if (!current[name] && !emergencyFieldNames.has(name)) return current
      const next = { ...current }
      delete next[name]
      if (emergencyFieldNames.has(name)) {
        for (const field of emergencyFieldNames) delete next[field]
      }
      if (name === 'applicant_type') delete next.has_taken_english_test
      if (
        name === 'citizenship_status' ||
        name === 'current_visa_type' ||
        name === 'visa_grant_number' ||
        name === 'visa_expiry_date'
      ) {
        delete next.current_visa_type
        delete next.visa_expiry_date
      }
      return next
    })
    if (error) setError('')
  }

  function validateCurrentStep() {
    const errors = validateStepFields(step, values)
    setFieldErrors(errors)
    const messages = Object.values(errors)
    if (messages.length) {
      setError(messages[0])
      return false
    }
    return true
  }

  async function saveProfile() {
    for (let index = 0; index < totalSteps; index += 1) {
      const stepValidationErrors = validateStepFields(index, values)
      if (Object.keys(stepValidationErrors).length) {
        setStep(index)
        setFieldErrors(stepValidationErrors)
        setError(Object.values(stepValidationErrors)[0])
        return
      }
    }

    setSaving(true)
    setError('')
    setFieldErrors({})
    const studentId = resolvedStudentId || id
    try {
      const payload = { ...values }
      for (const field of dateFields) payload[field] = payload[field] || null
      if (payload.has_taken_english_test === '') payload.has_taken_english_test = null
      else if (payload.has_taken_english_test !== undefined) {
        payload.has_taken_english_test = payload.has_taken_english_test === 'true'
      }

      const student = editing
        ? await updateStudent(studentId, payload)
        : await createStudent(payload)
      navigate(isStudentSelf ? '/profile' : `/students/${student.id}`)
    } catch (requestError) {
      const payload = requestError.payload
      if (payload && typeof payload === 'object' && !Array.isArray(payload)) {
        const mappedErrors = {}
        let firstErrorStep = -1
        for (const [key, detail] of Object.entries(payload)) {
          const message = Array.isArray(detail) ? detail.join(' ') : String(detail)
          if (key in blankValues) {
            mappedErrors[key] = message
            if (firstErrorStep === -1) firstErrorStep = findStepForField(key)
          }
        }
        if (Object.keys(mappedErrors).length) {
          setFieldErrors(mappedErrors)
          if (firstErrorStep !== -1) setStep(firstErrorStep)
        }
      }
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
      setFieldErrors({})
      setStep((current) => current + 1)
      return
    }
    await saveProfile()
  }

  if (loading) return <LoadingState label="Loading student record…" />
  if (error && editing && !values.first_name && !Object.keys(fieldErrors).length) {
    return <ErrorState message={error} onRetry={load} />
  }

  return (
    <div className="page-stack form-page">
      <Link className="back-link" to={isStudentSelf ? '/profile' : editing ? `/students/${id}` : '/students'}>
        <ArrowLeft size={16} /> Back
      </Link>
      <section className="page-heading">
        <div>
          <p className="eyebrow">STUDENT MANAGEMENT</p>
          <h1>{editing ? 'Edit student profile' : 'Register a student'}</h1>
          <p className="muted-copy">
            Step 1 of 3 in student readiness: Personal Details → Identity Documents → Education Details.
          </p>
        </div>
        <span className="step-count">Step {step + 1} of {totalSteps}</span>
      </section>

      <div className="step-progress"><span style={{ width: progress }} /></div>
      <form className="panel student-form" noValidate onSubmit={submit}>
        <div className="form-section-heading">
          <span className="step-number">{String(step + 1).padStart(2, '0')}</span>
          <div>
            <h2>{currentProfileStep?.title}</h2>
            <p>Fields marked with * are required. Optional fields may be left blank.</p>
          </div>
        </div>

        {error && <div className="inline-error" role="alert">{error}</div>}

        <div className="form-grid">
          {currentProfileStep?.fields.map((definition) => {
            const [name, , , baseRequired] = definition
            return (
              <Field
                definition={definition}
                errorMessage={fieldErrors[name]}
                isRequired={Boolean(baseRequired) || conditionalRequired.has(name)}
                key={name}
                onChange={changeField}
                value={values[name]}
              />
            )
          })}
        </div>

        <div className="form-actions">
          <button
            className="secondary-button"
            disabled={step === 0 || saving}
            onClick={() => {
              setError('')
              setFieldErrors({})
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
