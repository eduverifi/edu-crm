import { useCallback, useEffect, useMemo, useState } from 'react'
import { ArrowLeft, ArrowRight, Check, Plus, Trash2 } from 'lucide-react'
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom'

import { ErrorState, LoadingState } from '../components/Feedback'
import { countryOptions } from '../constants/countries'
import { useAuth } from '../context/useAuth'
import {
  createRelatedStudentRecord,
  createStudent,
  deleteRelatedStudentRecord,
  getMyProfile,
  getRelatedStudentRecords,
  getStudent,
  updateRelatedStudentRecord,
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
      ['last_name', 'Last name', 'text'],
      ['date_of_birth', 'Date of birth', 'date'],
      ['gender', 'Gender', 'select', false, [
        ['', 'Choose gender'], ['Male', 'Male'], ['Female', 'Female'], ['Other', 'Other'],
      ]],
      ['nationality', 'Nationality', 'text'],
      ['country_of_birth', 'Country of birth', 'select', false, countryOptions],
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
      ['country', 'Country', 'select', false, countryOptions],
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
      ['country_of_citizenship', 'Country of citizenship', 'select', false, countryOptions],
      ['country_of_current_residence', 'Current country of residence', 'select', false, countryOptions],
      ['current_visa_type', 'Current visa type', 'text'],
      ['visa_grant_number', 'Visa grant number', 'text'],
      ['visa_expiry_date', 'Visa expiry date', 'date'],
      ['has_taken_english_test', 'Has taken an English test?', 'select', false, [
        ['', 'Not specified'], ['true', 'Yes'], ['false', 'No'],
      ]],
    ],
  },
]

const relatedSteps = [
  {
    collection: 'identity_documents',
    title: 'Identity documents',
    description: 'Add passport or other identity document details. Document files are uploaded on the Documents page.',
    required: ['document_type', 'document_number'],
    fields: [
      { key: 'document_type', label: 'Document type', required: true },
      { key: 'document_number', label: 'Document number', required: true },
      { key: 'full_name_on_document', label: 'Name on document' },
      { key: 'issuing_country', label: 'Issuing country', type: 'select', options: countryOptions },
      { key: 'date_of_birth_on_document', label: 'Date of birth on document', type: 'date' },
      { key: 'document_issue_date', label: 'Issue date', type: 'date' },
      { key: 'document_expiry_date', label: 'Expiry date', type: 'date' },
      { key: 'is_primary_identity_document', label: 'Primary identity document', type: 'checkbox' },
    ],
  },
  {
    collection: 'english_tests',
    title: 'English language tests',
    description: 'Record English test attempts and scores, if available.',
    required: ['english_test_type'],
    fields: [
      { key: 'english_test_type', label: 'Test type', required: true },
      { key: 'test_date', label: 'Test date', type: 'date' },
      { key: 'test_registration_reference_number', label: 'Registration reference' },
      { key: 'overall_score', label: 'Overall score', type: 'number', step: '0.01' },
      { key: 'listening_score', label: 'Listening score', type: 'number', step: '0.01' },
      { key: 'reading_score', label: 'Reading score', type: 'number', step: '0.01' },
      { key: 'writing_score', label: 'Writing score', type: 'number', step: '0.01' },
      { key: 'speaking_score', label: 'Speaking score', type: 'number', step: '0.01' },
    ],
  },
  {
    collection: 'education_records',
    title: 'Education history',
    description: 'Add secondary or tertiary education records.',
    required: ['education_level'],
    fields: [
      { key: 'education_level', label: 'Education level', required: true, type: 'select', options: [
        ['', 'Choose level'], ['SECONDARY', 'Secondary / High School'], ['TERTIARY', 'University / Tertiary'],
      ] },
      { key: 'country_of_study', label: 'Country of study', type: 'select', options: countryOptions },
      { key: 'school_name', label: 'School name' },
      { key: 'institution_name', label: 'Institution name' },
      { key: 'institution_country', label: 'Institution country', type: 'select', options: countryOptions },
      { key: 'qualification_name', label: 'Qualification' },
      { key: 'field_of_study', label: 'Field of study' },
      { key: 'start_date', label: 'Start date', type: 'date' },
      { key: 'completed_status', label: 'Completed', type: 'select', options: [
        ['', 'Not specified'], ['true', 'Yes'], ['false', 'No'],
      ] },
      { key: 'completion_date', label: 'Completion date', type: 'date' },
      { key: 'grade_percentage_score', label: 'Percentage / grade' },
      { key: 'gpa_cgpa_final_grade', label: 'GPA / final grade' },
    ],
  },
  {
    collection: 'work_experiences',
    title: 'Work experience',
    description: 'Add employment history, if applicable.',
    required: ['employer_company_name', 'job_title'],
    fields: [
      { key: 'employer_company_name', label: 'Employer / company', required: true },
      { key: 'job_title', label: 'Job title', required: true },
      { key: 'country_of_employment', label: 'Country of employment', type: 'select', options: countryOptions },
      { key: 'employment_type', label: 'Employment type' },
      { key: 'start_date', label: 'Start date', type: 'date' },
      { key: 'end_date', label: 'End date', type: 'date' },
      { key: 'currently_employed', label: 'Currently employed', type: 'checkbox' },
    ],
  },
]

const dateFields = new Set(['date_of_birth', 'visa_expiry_date'])
const datetimeFields = new Set(['verification_date'])
const blankValues = Object.fromEntries(profileSteps.flatMap((step) => step.fields.map(([name]) => [name, ''])))
const blankRecords = Object.fromEntries(relatedSteps.map(({ collection }) => [collection, []]))
const totalSteps = profileSteps.length + relatedSteps.length + 1
const nullableDateFields = new Set([
  'date_of_birth_on_document',
  'document_issue_date',
  'document_expiry_date',
  'test_date',
  'start_date',
  'completion_date',
  'end_date',
])
const nullableNumberFields = new Set([
  'overall_score', 'listening_score', 'reading_score', 'writing_score', 'speaking_score',
])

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

function isBlankRecord(record) {
  return Object.entries(record).every(([key, value]) => key === 'id' || key === '_key' || value === '' || value === null || value === false)
}

function toLocalDateTime(value) {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  const localDate = new Date(date.getTime() - date.getTimezoneOffset() * 60000)
  return localDate.toISOString().slice(0, 16)
}

function recordPayload(record, fields) {
  const payload = {}
  for (const { key, type } of fields) {
    const value = record[key]
    if (key === 'verification_status' && !value) continue
    if (datetimeFields.has(key)) {
      payload[key] = value ? new Date(value).toISOString() : null
    } else if (nullableDateFields.has(key) || nullableNumberFields.has(key)) {
      payload[key] = value === '' || value === undefined ? null : value
    } else if (type === 'select' && ['completed_status'].includes(key)) {
      payload[key] = value === '' || value === undefined ? null : value === 'true'
    } else {
      payload[key] = value ?? (type === 'checkbox' ? false : '')
    }
  }
  return payload
}

function RecordEditor({ definition, records, onChange, onAdd, onRemove }) {
  return (
    <div className="related-form-list">
      {records.map((record, index) => (
        <section className="related-form-card" key={record.id || record._key || `${definition.collection}-${index}`}>
          <div className="related-form-heading">
            <strong>{definition.title} #{index + 1}</strong>
            <button className="remove-record-button" onClick={() => onRemove(index)} type="button">
              <Trash2 size={15} /> Remove
            </button>
          </div>
          <div className="form-grid">
            {definition.fields.map((field) => {
              const fieldId = `${definition.collection}-${record.id || record._key || index}-${field.key}`
              if (field.type === 'checkbox') {
                return (
                  <label className="checkbox-field" htmlFor={fieldId} key={field.key}>
                    <input
                      checked={Boolean(record[field.key])}
                      id={fieldId}
                      onChange={(event) => onChange(index, field.key, event.target.checked)}
                      type="checkbox"
                    />
                    <span>{field.label}</span>
                  </label>
                )
              }
              return (
                <label className={`form-field ${field.type === 'textarea' ? 'field-wide' : ''}`} htmlFor={fieldId} key={field.key}>
                  <span>{field.label}{field.required && <b aria-hidden="true"> *</b>}</span>
                  {field.type === 'textarea' ? (
                    <textarea id={fieldId} onChange={(event) => onChange(index, field.key, event.target.value)} rows="2" value={record[field.key] ?? ''} />
                  ) : field.type === 'select' ? (
                    <select id={fieldId} onChange={(event) => onChange(index, field.key, event.target.value)} value={record[field.key] ?? ''}>
                      {(record[field.key] && !field.options.some(([optionValue]) => optionValue === record[field.key])
                        ? [...field.options, [record[field.key], record[field.key]]]
                        : field.options
                      ).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                    </select>
                  ) : (
                    <input
                      id={fieldId}
                      onChange={(event) => onChange(index, field.key, event.target.value)}
                      step={field.step}
                      type={field.type || 'text'}
                      value={field.type === 'datetime-local' && record[field.key]
                        ? toLocalDateTime(record[field.key])
                        : record[field.key] ?? ''}
                    />
                  )}
                </label>
              )
            })}
          </div>
        </section>
      ))}
      <button className="secondary-button add-record-button" onClick={onAdd} type="button">
        <Plus size={16} /> Add {definition.title.toLowerCase()}
      </button>
      {!records.length && <p className="muted-copy">No records added. This section is optional.</p>}
    </div>
  )
}

export default function StudentFormPage() {
  const { id } = useParams()
  const { role } = useAuth()
  const location = useLocation()
  const navigate = useNavigate()
  const isStudentSelf = role === 'STUDENT' && !id
  const editing = Boolean(id) || isStudentSelf
  const draft = location.state?.draft
  const [resolvedStudentId, setResolvedStudentId] = useState(id || null)
  const [values, setValues] = useState(() => {
    const initial = { ...blankValues, ...(draft?.values || {}) }
    if (typeof initial.has_taken_english_test === 'boolean') {
      initial.has_taken_english_test = String(initial.has_taken_english_test)
    }
    return initial
  })
  const [records, setRecords] = useState(() => ({ ...blankRecords, ...(draft?.records || {}) }))
  const [deletedRecords, setDeletedRecords] = useState(() => draft?.deletedRecords || [])
  const [step, setStep] = useState(draft?.step || 0)
  const [loading, setLoading] = useState(editing)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(draft?.error || '')

  const load = useCallback(async () => {
    if (!editing) return
    setLoading(true)
    setError(draft?.error || '')
    try {
      const student = isStudentSelf ? await getMyProfile() : await getStudent(id)
      const targetId = student.id
      setResolvedStudentId(targetId)
      const related = await getRelatedStudentRecords(targetId)
      if (!draft) {
        setValues((current) => ({
          ...current,
          ...student,
          has_taken_english_test: student.has_taken_english_test == null
            ? ''
            : String(student.has_taken_english_test),
        }))
      }
      setRecords((current) => {
        const merged = { ...related }
        for (const definition of relatedSteps) {
          const collection = definition.collection
          const drafts = current[collection] || []
          merged[collection] = related[collection].map((record) => {
            const draftRecord = drafts.find((item) => item.id === record.id)
            return draftRecord ? { ...record, ...draftRecord } : record
          })
          merged[collection].push(...drafts.filter((item) => !item.id))
        }
        return merged
      })
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setLoading(false)
    }
  }, [editing, id, isStudentSelf, draft])

  useEffect(() => {
    load()
  }, [load])

  const reviewing = step === totalSteps - 1
  const progress = useMemo(() => `${((step + 1) / totalSteps) * 100}%`, [step])
  const currentProfileStep = profileSteps[step]
  const currentRelatedStep = relatedSteps[step - profileSteps.length]

  function changeField(event) {
    setValues((current) => ({ ...current, [event.target.name]: event.target.value }))
  }

  function changeRecord(collection, index, field, value) {
    setRecords((current) => ({
      ...current,
      [collection]: current[collection].map((record, itemIndex) =>
        itemIndex === index ? { ...record, [field]: value } : record,
      ),
    }))
  }

  function addRecord(collection) {
    setRecords((current) => ({
      ...current,
      [collection]: [...current[collection], { _key: `${Date.now()}-${current[collection].length}` }],
    }))
  }

  function removeRecord(collection, index) {
    const record = records[collection][index]
    if (record.id && !window.confirm('Remove this record? It will be permanently deleted when you save the student.')) return
    if (record.id) setDeletedRecords((current) => [...current, { collection, id: record.id }])
    setRecords((current) => ({
      ...current,
      [collection]: current[collection].filter((_, itemIndex) => itemIndex !== index),
    }))
  }

  function validateCurrentStep() {
    if (currentProfileStep) {
      const [requiredName] = currentProfileStep.fields.find((field) => field[3]) || []
      if (requiredName && !values[requiredName]?.trim()) {
        setError(`${currentProfileStep.fields.find((field) => field[0] === requiredName)?.[1]} is required.`)
        return false
      }
    }
    if (currentRelatedStep) {
      const recordsInStep = records[currentRelatedStep.collection] || []
      for (let index = 0; index < recordsInStep.length; index += 1) {
        const record = recordsInStep[index]
        if (!record.id && isBlankRecord(record)) continue
        const missing = currentRelatedStep.required.find((field) => !String(record[field] ?? '').trim())
        if (missing) {
          const label = currentRelatedStep.fields.find((field) => field.key === missing)?.label || missing
          setError(`${label} is required for record ${index + 1}.`)
          return false
        }
      }
    }
    return true
  }

  async function saveProfileAndRecords() {
    setSaving(true)
    setError('')
    let studentId = resolvedStudentId || id
    let workingRecords = { ...records }
    let remainingDeletes = [...deletedRecords]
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
      delete payload.profile_checklist
      delete payload.created_at
      delete payload.updated_at

      const student = editing
        ? await updateStudent(studentId, payload)
        : await createStudent(payload)
      studentId = student.id

      for (const definition of relatedSteps) {
        const collection = definition.collection
        const savedRecords = [...(workingRecords[collection] || [])]
        for (let index = 0; index < savedRecords.length; index += 1) {
          const record = savedRecords[index]
          if (!record.id && isBlankRecord(record)) continue
          const recordData = recordPayload(record, definition.fields)
          const saved = record.id
            ? await updateRelatedStudentRecord(collection, record.id, recordData)
            : await createRelatedStudentRecord(collection, studentId, recordData)
          savedRecords[index] = saved
          workingRecords = { ...workingRecords, [collection]: savedRecords }
          setRecords((current) => ({ ...current, [collection]: savedRecords }))
        }
      }

      for (const item of remainingDeletes) {
        await deleteRelatedStudentRecord(item.collection, item.id)
        remainingDeletes = remainingDeletes.filter((entry) => entry.id !== item.id || entry.collection !== item.collection)
        setDeletedRecords((current) => current.filter((entry) => entry.id !== item.id || entry.collection !== item.collection))
      }
      navigate(isStudentSelf ? '/profile' : `/students/${studentId}`)
    } catch (requestError) {
      if (studentId && !editing) {
        navigate(`/students/${studentId}/edit`, {
          replace: true,
          state: {
            draft: {
              values,
              records: workingRecords,
              deletedRecords: remainingDeletes,
              step: totalSteps - 1,
              error: `Student profile was saved, but some related information could not be saved. ${requestError.message}`,
            },
          },
        })
      }
      setError(studentId && !editing
        ? `Student profile was saved, but some related information could not be saved. ${requestError.message}`
        : requestError.message)
    } finally {
      setSaving(false)
    }
  }

  async function submit(event) {
    event.preventDefault()
    setError('')
    if (!reviewing) {
      if (!validateCurrentStep()) return
      setStep((current) => current + 1)
      return
    }
    await saveProfileAndRecords()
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
          <p className="muted-copy">Complete the student profile and any available identity, test, education, and work records.</p>
        </div>
        <span className="step-count">Step {step + 1} of {totalSteps}</span>
      </section>

      <div className="step-progress"><span style={{ width: progress }} /></div>
      <form className="panel student-form" onSubmit={submit}>
        <div className="form-section-heading">
          <span className="step-number">{String(step + 1).padStart(2, '0')}</span>
          <div>
            <h2>{reviewing ? 'Review your information' : currentProfileStep?.title || currentRelatedStep?.title}</h2>
            <p>
              {reviewing
                ? 'Confirm the details before saving this student profile.'
                : currentRelatedStep?.description || 'Enter the information available. Optional fields may be left blank.'}
            </p>
          </div>
        </div>

        {error && <div className="inline-error" role="alert">{error}</div>}

        {currentProfileStep && (
          <div className="form-grid">
            {currentProfileStep.fields.map((definition) => (
              <Field
                definition={definition}
                key={definition[0]}
                onChange={changeField}
                value={values[definition[0]]}
              />
            ))}
          </div>
        )}
        {currentRelatedStep && (
          <RecordEditor
            definition={currentRelatedStep}
            onAdd={() => addRecord(currentRelatedStep.collection)}
            onChange={(index, field, value) => changeRecord(currentRelatedStep.collection, index, field, value)}
            onRemove={(index) => removeRecord(currentRelatedStep.collection, index)}
            records={records[currentRelatedStep.collection] || []}
          />
        )}
        {reviewing && (
          <div className="review-grid">
            {profileSteps.flatMap((section) => section.fields)
              .filter(([name]) => values[name])
              .map(([name, label]) => (
                <div className="review-item" key={name}>
                  <span>{label}</span>
                  <strong>{String(values[name])}</strong>
                </div>
              ))}
            {relatedSteps.map(({ collection, title }) => (
              <div className="review-item" key={collection}>
                <span>{title}</span>
                <strong>{(records[collection] || []).filter((record) => !isBlankRecord(record)).length} records</strong>
              </div>
            ))}
            <p className="full-span muted-copy">
              Related records are saved through their own Django API endpoints. File uploads are not supported by these endpoints.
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
