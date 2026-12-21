import { useEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowLeft,
  Award,
  Building2,
  Check,
  Edit3,
  ExternalLink,
  FileText,
  Globe,
  Image as ImageIcon,
  Info,
  LoaderCircle,
  Mail,
  MapPin,
  Phone,
  ShieldCheck,
  Trash2,
  Upload,
  X,
} from 'lucide-react'
import { Link } from 'react-router-dom'

import { countryOptions } from '../constants/countries'
import { useSyncedError } from '../utils/alertBus'

const INSTITUTION_TYPES = [
  'Public University',
  'Private University',
  'Deemed University',
  'Autonomous Institution',
  'Other',
]

const MAX_IMAGE_BYTES = 5 * 1024 * 1024
const MAX_DOC_BYTES = 10 * 1024 * 1024
const MAX_CAMPUS_IMAGES = 12

const IMAGE_EXTENSIONS = ['jpg', 'jpeg', 'png']
const DOC_EXTENSIONS = ['pdf', 'jpg', 'jpeg', 'png']
const PDF_EXTENSIONS = ['pdf']

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const PHONE_REGEX = /^[0-9+\-\s()]{7,30}$/
const CURRENT_YEAR = new Date().getFullYear()

function getFileExtension(name = '') {
  const parts = String(name).toLowerCase().split('.')
  return parts.length > 1 ? parts.pop() : ''
}

function getFileNameFromUrl(url = '') {
  if (!url) return ''
  try {
    const clean = url.split('?')[0]
    return decodeURIComponent(clean.split('/').pop() || '')
  } catch {
    return String(url).split('/').pop() || ''
  }
}

function resolveMediaUrl(url = '') {
  if (!url) return ''
  try {
    const parsed = new URL(url, window.location.origin)
    if (parsed.pathname.startsWith('/media/')) {
      return `${parsed.pathname}${parsed.search}`
    }
    return url
  } catch {
    return url
  }
}

function formatBytes(bytes) {
  if (!Number.isFinite(bytes) || bytes <= 0) return ''
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`
}

function isImagePath(path = '') {
  return IMAGE_EXTENSIONS.includes(getFileExtension(path.split('?')[0]))
}

function toEditableFields(university) {
  return {
    name: university?.name || '',
    institution_type: university?.institution_type || '',
    established_year:
      university?.established_year !== null && university?.established_year !== undefined
        ? String(university.established_year)
        : '',
    registration_number: university?.registration_number || '',
    description: university?.description || '',
    website: university?.website || '',
    official_email: university?.official_email || '',
    admissions_email: university?.admissions_email || '',
    phone_number: university?.phone_number || '',
    admissions_contact_person: university?.admissions_contact_person || '',
    admissions_contact_number: university?.admissions_contact_number || '',
    country: university?.country || '',
    state: university?.state || '',
    city: university?.city || '',
    address_line_1: university?.address_line_1 || '',
    address_line_2: university?.address_line_2 || '',
    postal_code: university?.postal_code || '',
    accreditation_body: university?.accreditation_body || '',
    accreditation_grade: university?.accreditation_grade || '',
    accreditation_reference_number: university?.accreditation_reference_number || '',
  }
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

function validateProfileFields(fields) {
  const errors = {}
  const currentYear = new Date().getFullYear()

  if (!fields.name.trim()) {
    errors.name = 'University name is required.'
  } else if (fields.name.trim().length > 255) {
    errors.name = 'University name cannot exceed 255 characters.'
  }

  if (fields.established_year.trim()) {
    const yearNum = Number(fields.established_year.trim())
    if (!Number.isInteger(yearNum) || yearNum < 1000 || yearNum > currentYear) {
      errors.established_year = `Enter a valid year between 1000 and ${currentYear}.`
    }
  }

  if (fields.website.trim()) {
    try {
      const parsed = new URL(fields.website.trim())
      if (!['http:', 'https:'].includes(parsed.protocol)) {
        errors.website = 'Website URL must start with http:// or https://.'
      }
    } catch {
      errors.website = 'Enter a valid website URL (e.g., https://university.edu).'
    }
  }

  if (fields.official_email.trim() && !EMAIL_REGEX.test(fields.official_email.trim())) {
    errors.official_email = 'Enter a valid official email address.'
  }

  if (fields.admissions_email.trim() && !EMAIL_REGEX.test(fields.admissions_email.trim())) {
    errors.admissions_email = 'Enter a valid admissions email address.'
  }

  if (fields.phone_number.trim() && !PHONE_REGEX.test(fields.phone_number.trim())) {
    errors.phone_number = 'Enter a valid contact number (7–30 digits or +, -, spaces).'
  }

  if (
    fields.admissions_contact_number.trim() &&
    !PHONE_REGEX.test(fields.admissions_contact_number.trim())
  ) {
    errors.admissions_contact_number =
      'Enter a valid admissions contact number (7–30 digits or +, -, spaces).'
  }

  return errors
}

function validateSingleFile(file, allowedExtensions, maxBytes, label) {
  if (!file) return ''
  const ext = getFileExtension(file.name)
  if (!allowedExtensions.includes(ext)) {
    return `${label} must be ${allowedExtensions.map((item) => item.toUpperCase()).join(', ')}.`
  }
  if (file.size > maxBytes) {
    return `${label} cannot exceed ${Math.round(maxBytes / (1024 * 1024))} MB.`
  }
  return ''
}

function computeCompletion({
  fields,
  hasLogo,
  hasCert,
  hasBrochure,
  campusImageCount,
}) {
  const checks = [
    Boolean(fields.name.trim()),
    hasLogo,
    Boolean(fields.institution_type),
    Boolean(fields.established_year.trim()),
    Boolean(fields.registration_number.trim()),
    Boolean(fields.description.trim()),
    Boolean(fields.website.trim()),
    Boolean(fields.official_email.trim()),
    Boolean(fields.admissions_email.trim()),
    Boolean(fields.phone_number.trim()),
    Boolean(fields.admissions_contact_person.trim()),
    Boolean(fields.admissions_contact_number.trim()),
    Boolean(fields.country.trim()),
    Boolean(fields.state.trim()),
    Boolean(fields.city.trim()),
    Boolean(fields.address_line_1.trim()),
    Boolean(fields.postal_code.trim()),
    Boolean(fields.accreditation_body.trim()),
    Boolean(fields.accreditation_grade.trim()),
    Boolean(fields.accreditation_reference_number.trim()),
    hasCert,
    hasBrochure,
    campusImageCount > 0,
  ]
  const completed = checks.filter(Boolean).length
  const total = checks.length
  return {
    percentage: Math.round((completed / total) * 100),
    completed,
    total,
  }
}

export default function UniversityProfileSection({
  university,
  loginEmail,
  onSaveProfile,
}) {
  const [isEditing, setIsEditing] = useState(false)
  const [fields, setFields] = useState(() => toEditableFields(university))
  const [fieldErrors, setFieldErrors] = useState({})
  const [formError, setFormError] = useState('')
  const [successMessage, setSuccessMessage] = useState('')

  useSyncedError(formError, { title: 'University profile error' })
  const [saving, setSaving] = useState(false)

  // Pending file uploads & removal flags
  const [logoUpload, setLogoUpload] = useState(null) // { file, previewUrl }
  const [removeLogo, setRemoveLogo] = useState(false)

  const [certUpload, setCertUpload] = useState(null) // { file, previewUrl, isImage }
  const [removeCert, setRemoveCert] = useState(false)

  const [brochureUpload, setBrochureUpload] = useState(null) // { file, previewUrl }
  const [removeBrochure, setRemoveBrochure] = useState(false)

  const [campusUploads, setCampusUploads] = useState([]) // [{ id, file, previewUrl }]
  const [removeCampusIds, setRemoveCampusIds] = useState([])

  const objectUrlsRef = useRef(new Set())

  function createTrackedUrl(file) {
    const url = URL.createObjectURL(file)
    objectUrlsRef.current.add(url)
    return url
  }

  function revokeTrackedUrl(url) {
    if (url && objectUrlsRef.current.has(url)) {
      URL.revokeObjectURL(url)
      objectUrlsRef.current.delete(url)
    }
  }

  function clearPendingMedia() {
    if (logoUpload?.previewUrl) revokeTrackedUrl(logoUpload.previewUrl)
    if (certUpload?.previewUrl) revokeTrackedUrl(certUpload.previewUrl)
    if (brochureUpload?.previewUrl) revokeTrackedUrl(brochureUpload.previewUrl)
    for (const item of campusUploads) {
      revokeTrackedUrl(item.previewUrl)
    }
    setLogoUpload(null)
    setRemoveLogo(false)
    setCertUpload(null)
    setRemoveCert(false)
    setBrochureUpload(null)
    setRemoveBrochure(false)
    setCampusUploads([])
    setRemoveCampusIds([])
  }

  useEffect(() => {
    const urls = objectUrlsRef.current
    return () => {
      for (const url of urls) {
        URL.revokeObjectURL(url)
      }
      urls.clear()
    }
  }, [])

  const existingLogoUrl = resolveMediaUrl(university?.logo)
  const existingCertUrl = resolveMediaUrl(university?.accreditation_certificate)
  const existingBrochureUrl = resolveMediaUrl(university?.brochure)
  const existingCampusImages = university?.campus_images || []

  const activeFields = isEditing ? fields : toEditableFields(university)
  const effectiveLogoUrl = isEditing
    ? logoUpload?.previewUrl || (removeLogo ? '' : existingLogoUrl)
    : existingLogoUrl
  const effectiveCertUrl = isEditing
    ? certUpload?.previewUrl || (removeCert ? '' : existingCertUrl)
    : existingCertUrl
  const effectiveBrochureUrl = isEditing
    ? brochureUpload?.previewUrl || (removeBrochure ? '' : existingBrochureUrl)
    : existingBrochureUrl

  const activeCampusCount = isEditing
    ? existingCampusImages.filter((item) => !removeCampusIds.includes(item.id)).length +
      campusUploads.length
    : existingCampusImages.length

  const completion = useMemo(() => {
    if (!isEditing && university?.profile_completion) {
      return university.profile_completion
    }
    return computeCompletion({
      fields: activeFields,
      hasLogo: Boolean(effectiveLogoUrl),
      hasCert: Boolean(effectiveCertUrl),
      hasBrochure: Boolean(effectiveBrochureUrl),
      campusImageCount: activeCampusCount,
    })
  }, [
    isEditing,
    university,
    activeFields,
    effectiveLogoUrl,
    effectiveCertUrl,
    effectiveBrochureUrl,
    activeCampusCount,
  ])

  function startEditing() {
    clearPendingMedia()
    setFields(toEditableFields(university))
    setFieldErrors({})
    setFormError('')
    setSuccessMessage('')
    setIsEditing(true)
  }

  function handleCancel() {
    clearPendingMedia()
    setFields(toEditableFields(university))
    setFieldErrors({})
    setFormError('')
    setIsEditing(false)
  }

  function updateField(name, value) {
    setFields((prev) => ({ ...prev, [name]: value }))
    setFieldErrors((prev) => {
      if (!prev[name]) return prev
      const next = { ...prev }
      delete next[name]
      return next
    })
  }

  function clearFieldError(name) {
    setFieldErrors((prev) => {
      if (!prev[name]) return prev
      const next = { ...prev }
      delete next[name]
      return next
    })
  }

  function handleLogoSelect(event) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    const err = validateSingleFile(file, IMAGE_EXTENSIONS, MAX_IMAGE_BYTES, 'University logo')
    if (err) {
      setFieldErrors((prev) => ({ ...prev, logo: err }))
      return
    }
    clearFieldError('logo')
    if (logoUpload?.previewUrl) revokeTrackedUrl(logoUpload.previewUrl)
    setLogoUpload({ file, previewUrl: createTrackedUrl(file) })
    setRemoveLogo(false)
  }

  function handleCertSelect(event) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    const err = validateSingleFile(
      file,
      DOC_EXTENSIONS,
      MAX_DOC_BYTES,
      'Accreditation certificate',
    )
    if (err) {
      setFieldErrors((prev) => ({ ...prev, accreditation_certificate: err }))
      return
    }
    clearFieldError('accreditation_certificate')
    if (certUpload?.previewUrl) revokeTrackedUrl(certUpload.previewUrl)
    const isImg = IMAGE_EXTENSIONS.includes(getFileExtension(file.name))
    setCertUpload({ file, previewUrl: createTrackedUrl(file), isImage: isImg })
    setRemoveCert(false)
  }

  function handleBrochureSelect(event) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    const err = validateSingleFile(file, PDF_EXTENSIONS, MAX_DOC_BYTES, 'University brochure')
    if (err) {
      setFieldErrors((prev) => ({ ...prev, brochure: err }))
      return
    }
    clearFieldError('brochure')
    if (brochureUpload?.previewUrl) revokeTrackedUrl(brochureUpload.previewUrl)
    setBrochureUpload({ file, previewUrl: createTrackedUrl(file) })
    setRemoveBrochure(false)
  }

  function handleCampusSelect(event) {
    const selectedFiles = Array.from(event.target.files || [])
    event.target.value = ''
    if (!selectedFiles.length) return

    const remainingExisting = existingCampusImages.filter(
      (item) => !removeCampusIds.includes(item.id),
    ).length
    if (remainingExisting + campusUploads.length + selectedFiles.length > MAX_CAMPUS_IMAGES) {
      setFieldErrors((prev) => ({
        ...prev,
        campus_images_upload: `You can store up to ${MAX_CAMPUS_IMAGES} campus images in total.`,
      }))
      return
    }

    const errors = []
    const validEntries = []
    for (const file of selectedFiles) {
      const err = validateSingleFile(file, IMAGE_EXTENSIONS, MAX_IMAGE_BYTES, file.name)
      if (err) {
        errors.push(err)
      } else {
        validEntries.push({
          id: `${file.name}-${file.size}-${Date.now()}-${Math.random()}`,
          file,
          previewUrl: createTrackedUrl(file),
        })
      }
    }

    if (errors.length) {
      setFieldErrors((prev) => ({ ...prev, campus_images_upload: errors.join(' ') }))
    } else {
      clearFieldError('campus_images_upload')
    }

    if (validEntries.length) {
      setCampusUploads((prev) => [...prev, ...validEntries])
    }
  }

  function removePendingCampusImage(tempId) {
    setCampusUploads((prev) => {
      const target = prev.find((item) => item.id === tempId)
      if (target) revokeTrackedUrl(target.previewUrl)
      return prev.filter((item) => item.id !== tempId)
    })
    clearFieldError('campus_images_upload')
  }

  function toggleRemoveExistingCampusImage(imageId) {
    setRemoveCampusIds((prev) =>
      prev.includes(imageId) ? prev.filter((id) => id !== imageId) : [...prev, imageId],
    )
    clearFieldError('campus_images_upload')
  }

  async function handleSubmit(event) {
    event.preventDefault()
    const clientErrors = validateProfileFields(fields)
    if (Object.keys(clientErrors).length > 0) {
      setFieldErrors(clientErrors)
      setFormError('Please review the highlighted fields and fix validation errors.')
      return
    }

    setSaving(true)
    setFormError('')
    setSuccessMessage('')
    setFieldErrors({})

    const formData = new FormData()
    for (const [key, value] of Object.entries(fields)) {
      formData.append(key, value.trim())
    }

    if (logoUpload?.file) {
      formData.append('logo', logoUpload.file)
    } else if (removeLogo) {
      formData.append('remove_logo', 'true')
    }

    if (certUpload?.file) {
      formData.append('accreditation_certificate', certUpload.file)
    } else if (removeCert) {
      formData.append('remove_accreditation_certificate', 'true')
    }

    if (brochureUpload?.file) {
      formData.append('brochure', brochureUpload.file)
    } else if (removeBrochure) {
      formData.append('remove_brochure', 'true')
    }

    for (const item of campusUploads) {
      formData.append('campus_images_upload', item.file)
    }

    for (const id of removeCampusIds) {
      formData.append('remove_campus_image_ids', String(id))
    }

    try {
      const updated = await onSaveProfile(formData)
      clearPendingMedia()
      setFields(toEditableFields(updated))
      setIsEditing(false)
      setSuccessMessage('University profile updated successfully.')
    } catch (requestError) {
      const apiErrors = extractApiFieldErrors(requestError.payload)
      setFieldErrors(apiErrors)
      setFormError(requestError.message || 'Unable to save university profile.')
    } finally {
      setSaving(false)
    }
  }

  const displayName = university?.name || 'University Profile'
  const initials = displayName.trim().slice(0, 2).toUpperCase() || 'UN'
  const locationSummary = [university?.city, university?.state, university?.country]
    .filter(Boolean)
    .join(', ')

  return (
    <div className="uni-profile-wrapper">
      <div className="uni-profile-topbar">
        <Link className="back-link" to="/university/dashboard">
          <ArrowLeft size={16} /> Back to dashboard
        </Link>
      </div>

      {successMessage && (
        <div className="uni-profile-success" role="status">
          <span>{successMessage}</span>
          <button
            type="button"
            className="inline-dismiss"
            aria-label="Dismiss success message"
            onClick={() => setSuccessMessage('')}
          >
            <X size={16} />
          </button>
        </div>
      )}

      {formError && (
        <div className="inline-error" role="alert">
          {formError}
        </div>
      )}

      {/* Profile Header & Completion */}
      <section className="panel uni-profile-header-card">
        <div className="uni-profile-header-main">
          <div className="uni-profile-logo-box">
            {effectiveLogoUrl ? (
              <img
                src={effectiveLogoUrl}
                alt={`${displayName} logo`}
                className="uni-profile-logo-img"
              />
            ) : (
              <span className="uni-profile-logo-fallback">{initials}</span>
            )}
          </div>

          <div className="uni-profile-header-copy">
            <div className="uni-profile-title-row">
              <p className="eyebrow">INSTITUTION PROFILE</p>
              <span
                className={`status-badge status-${(university?.status || 'active').toLowerCase()}`}
              >
                {university?.status || 'ACTIVE'}
              </span>
            </div>
            <h1>{displayName}</h1>
            <div className="uni-profile-meta">
              {university?.institution_type && (
                <span>
                  <Building2 size={14} /> {university.institution_type}
                </span>
              )}
              {university?.established_year && (
                <span>Est. {university.established_year}</span>
              )}
              {locationSummary && (
                <span>
                  <MapPin size={14} /> {locationSummary}
                </span>
              )}
              {university?.website && (
                <a href={university.website} target="_blank" rel="noopener noreferrer">
                  <Globe size={14} /> Official Website <ExternalLink size={12} />
                </a>
              )}
            </div>
          </div>

          <div className="uni-profile-header-actions">
            {!isEditing ? (
              <button type="button" className="primary-button" onClick={startEditing}>
                <Edit3 size={16} /> Edit Profile
              </button>
            ) : (
              <button
                type="button"
                className="secondary-button"
                disabled={saving}
                onClick={handleCancel}
              >
                Cancel
              </button>
            )}
          </div>
        </div>

        <div className="uni-completion-box">
          <div className="uni-completion-row">
            <span>Profile Completion</span>
            <strong>
              {completion.percentage}% ({completion.completed} of {completion.total} fields)
            </strong>
          </div>
          <div
            className="uni-completion-bar"
            role="progressbar"
            aria-valuenow={completion.percentage}
            aria-valuemin={0}
            aria-valuemax={100}
          >
            <span style={{ width: `${completion.percentage}%` }} />
          </div>
        </div>
      </section>

      {isEditing ? (
        <form className="uni-profile-form" onSubmit={handleSubmit} noValidate>
          {/* Section 1: Institutional Information */}
          <section className="panel uni-profile-section">
            <div className="uni-section-header">
              <span className="uni-section-icon">
                <Building2 size={18} />
              </span>
              <div>
                <h2>1. Institutional Information</h2>
                <p>Core identity, classification, registration, and institutional overview.</p>
              </div>
            </div>

            <div className="form-grid">
              <label className="form-field" htmlFor="uni-name">
                <span>
                  University Name <b>*</b>
                </span>
                <input
                  id="uni-name"
                  type="text"
                  required
                  disabled={saving}
                  aria-invalid={Boolean(fieldErrors.name)}
                  value={fields.name}
                  onChange={(e) => updateField('name', e.target.value)}
                />
                {fieldErrors.name && (
                  <small className="course-field-error">{fieldErrors.name}</small>
                )}
              </label>

              <label className="form-field" htmlFor="uni-institution-type">
                <span>Institution Type</span>
                <select
                  id="uni-institution-type"
                  disabled={saving}
                  aria-invalid={Boolean(fieldErrors.institution_type)}
                  value={fields.institution_type}
                  onChange={(e) => updateField('institution_type', e.target.value)}
                >
                  <option value="">Select institution type</option>
                  {INSTITUTION_TYPES.map((typeOption) => (
                    <option key={typeOption} value={typeOption}>
                      {typeOption}
                    </option>
                  ))}
                </select>
                {fieldErrors.institution_type && (
                  <small className="course-field-error">{fieldErrors.institution_type}</small>
                )}
              </label>

              <label className="form-field" htmlFor="uni-established-year">
                <span>Established Year</span>
                <input
                  id="uni-established-year"
                  type="number"
                  min="1000"
                  max={CURRENT_YEAR}
                  placeholder="e.g. 1965"
                  disabled={saving}
                  aria-invalid={Boolean(fieldErrors.established_year)}
                  value={fields.established_year}
                  onChange={(e) => updateField('established_year', e.target.value)}
                />
                {fieldErrors.established_year && (
                  <small className="course-field-error">{fieldErrors.established_year}</small>
                )}
              </label>

              <label className="form-field" htmlFor="uni-registration-number">
                <span>Registration Number</span>
                <input
                  id="uni-registration-number"
                  type="text"
                  placeholder="Official registration or charter ID"
                  disabled={saving}
                  aria-invalid={Boolean(fieldErrors.registration_number)}
                  value={fields.registration_number}
                  onChange={(e) => updateField('registration_number', e.target.value)}
                />
                {fieldErrors.registration_number && (
                  <small className="course-field-error">
                    {fieldErrors.registration_number}
                  </small>
                )}
              </label>

              <label className="form-field field-wide" htmlFor="uni-website">
                <span>Official Website</span>
                <input
                  id="uni-website"
                  type="url"
                  placeholder="https://www.university.edu"
                  disabled={saving}
                  aria-invalid={Boolean(fieldErrors.website)}
                  value={fields.website}
                  onChange={(e) => updateField('website', e.target.value)}
                />
                {fieldErrors.website && (
                  <small className="course-field-error">{fieldErrors.website}</small>
                )}
              </label>

              <label className="form-field field-wide" htmlFor="uni-description">
                <span>University Description</span>
                <textarea
                  id="uni-description"
                  rows="4"
                  placeholder="Describe your university's history, academic strengths, and campus life."
                  disabled={saving}
                  aria-invalid={Boolean(fieldErrors.description)}
                  value={fields.description}
                  onChange={(e) => updateField('description', e.target.value)}
                />
                {fieldErrors.description && (
                  <small className="course-field-error">{fieldErrors.description}</small>
                )}
              </label>
            </div>
          </section>

          {/* Section 2: Contact Information */}
          <section className="panel uni-profile-section">
            <div className="uni-section-header">
              <span className="uni-section-icon">
                <Mail size={18} />
              </span>
              <div>
                <h2>2. Contact Information</h2>
                <p>Public institutional and admissions contact points.</p>
              </div>
            </div>

            {loginEmail && (
              <div className="uni-info-callout">
                <Info size={16} />
                <span>
                  Account login email: <strong>{loginEmail}</strong>. Login credentials are
                  managed separately and will not change when you update contact emails.
                </span>
              </div>
            )}

            <div className="form-grid">
              <label className="form-field" htmlFor="uni-official-email">
                <span>Official Email</span>
                <input
                  id="uni-official-email"
                  type="email"
                  placeholder="info@university.edu"
                  disabled={saving}
                  aria-invalid={Boolean(fieldErrors.official_email)}
                  value={fields.official_email}
                  onChange={(e) => updateField('official_email', e.target.value)}
                />
                {fieldErrors.official_email && (
                  <small className="course-field-error">{fieldErrors.official_email}</small>
                )}
              </label>

              <label className="form-field" htmlFor="uni-admissions-email">
                <span>Admissions Email</span>
                <input
                  id="uni-admissions-email"
                  type="email"
                  placeholder="admissions@university.edu"
                  disabled={saving}
                  aria-invalid={Boolean(fieldErrors.admissions_email)}
                  value={fields.admissions_email}
                  onChange={(e) => updateField('admissions_email', e.target.value)}
                />
                {fieldErrors.admissions_email && (
                  <small className="course-field-error">{fieldErrors.admissions_email}</small>
                )}
              </label>

              <label className="form-field" htmlFor="uni-phone-number">
                <span>Contact Number</span>
                <input
                  id="uni-phone-number"
                  type="tel"
                  placeholder="+1 555 123 4567"
                  disabled={saving}
                  aria-invalid={Boolean(fieldErrors.phone_number)}
                  value={fields.phone_number}
                  onChange={(e) => updateField('phone_number', e.target.value)}
                />
                {fieldErrors.phone_number && (
                  <small className="course-field-error">{fieldErrors.phone_number}</small>
                )}
              </label>

              <label className="form-field" htmlFor="uni-admissions-contact-person">
                <span>Admissions Contact Person</span>
                <input
                  id="uni-admissions-contact-person"
                  type="text"
                  placeholder="Full name of admissions lead"
                  disabled={saving}
                  aria-invalid={Boolean(fieldErrors.admissions_contact_person)}
                  value={fields.admissions_contact_person}
                  onChange={(e) => updateField('admissions_contact_person', e.target.value)}
                />
                {fieldErrors.admissions_contact_person && (
                  <small className="course-field-error">
                    {fieldErrors.admissions_contact_person}
                  </small>
                )}
              </label>

              <label className="form-field" htmlFor="uni-admissions-contact-number">
                <span>Admissions Contact Number</span>
                <input
                  id="uni-admissions-contact-number"
                  type="tel"
                  placeholder="+1 555 987 6543"
                  disabled={saving}
                  aria-invalid={Boolean(fieldErrors.admissions_contact_number)}
                  value={fields.admissions_contact_number}
                  onChange={(e) => updateField('admissions_contact_number', e.target.value)}
                />
                {fieldErrors.admissions_contact_number && (
                  <small className="course-field-error">
                    {fieldErrors.admissions_contact_number}
                  </small>
                )}
              </label>
            </div>
          </section>

          {/* Section 3: Address Information */}
          <section className="panel uni-profile-section">
            <div className="uni-section-header">
              <span className="uni-section-icon">
                <MapPin size={18} />
              </span>
              <div>
                <h2>3. Address Information</h2>
                <p>Primary campus location and mailing address.</p>
              </div>
            </div>

            <div className="form-grid">
              <label className="form-field" htmlFor="uni-country">
                <span>Country</span>
                <select
                  id="uni-country"
                  disabled={saving}
                  aria-invalid={Boolean(fieldErrors.country)}
                  value={fields.country}
                  onChange={(e) => updateField('country', e.target.value)}
                >
                  {(fields.country && !countryOptions.some(([optionValue]) => optionValue === fields.country)
                    ? [...countryOptions, [fields.country, fields.country]]
                    : countryOptions
                  ).map(([optValue, optLabel]) => (
                    <option key={optValue} value={optValue}>{optLabel}</option>
                  ))}
                </select>
                {fieldErrors.country && (
                  <small className="course-field-error">{fieldErrors.country}</small>
                )}
              </label>

              <label className="form-field" htmlFor="uni-state">
                <span>State / Province</span>
                <input
                  id="uni-state"
                  type="text"
                  disabled={saving}
                  aria-invalid={Boolean(fieldErrors.state)}
                  value={fields.state}
                  onChange={(e) => updateField('state', e.target.value)}
                />
                {fieldErrors.state && (
                  <small className="course-field-error">{fieldErrors.state}</small>
                )}
              </label>

              <label className="form-field" htmlFor="uni-city">
                <span>City</span>
                <input
                  id="uni-city"
                  type="text"
                  disabled={saving}
                  aria-invalid={Boolean(fieldErrors.city)}
                  value={fields.city}
                  onChange={(e) => updateField('city', e.target.value)}
                />
                {fieldErrors.city && (
                  <small className="course-field-error">{fieldErrors.city}</small>
                )}
              </label>

              <label className="form-field" htmlFor="uni-postal-code">
                <span>Postal Code</span>
                <input
                  id="uni-postal-code"
                  type="text"
                  disabled={saving}
                  aria-invalid={Boolean(fieldErrors.postal_code)}
                  value={fields.postal_code}
                  onChange={(e) => updateField('postal_code', e.target.value)}
                />
                {fieldErrors.postal_code && (
                  <small className="course-field-error">{fieldErrors.postal_code}</small>
                )}
              </label>

              <label className="form-field field-wide" htmlFor="uni-address-line-1">
                <span>Address Line 1</span>
                <input
                  id="uni-address-line-1"
                  type="text"
                  disabled={saving}
                  aria-invalid={Boolean(fieldErrors.address_line_1)}
                  value={fields.address_line_1}
                  onChange={(e) => updateField('address_line_1', e.target.value)}
                />
                {fieldErrors.address_line_1 && (
                  <small className="course-field-error">{fieldErrors.address_line_1}</small>
                )}
              </label>

              <label className="form-field field-wide" htmlFor="uni-address-line-2">
                <span>Address Line 2</span>
                <input
                  id="uni-address-line-2"
                  type="text"
                  disabled={saving}
                  aria-invalid={Boolean(fieldErrors.address_line_2)}
                  value={fields.address_line_2}
                  onChange={(e) => updateField('address_line_2', e.target.value)}
                />
                {fieldErrors.address_line_2 && (
                  <small className="course-field-error">{fieldErrors.address_line_2}</small>
                )}
              </label>
            </div>
          </section>

          {/* Section 4: Accreditation Information */}
          <section className="panel uni-profile-section">
            <div className="uni-section-header">
              <span className="uni-section-icon">
                <Award size={18} />
              </span>
              <div>
                <h2>4. Accreditation Information</h2>
                <p>Optional institutional accreditation details and certificate upload.</p>
              </div>
            </div>

            <div className="form-grid">
              <label className="form-field" htmlFor="uni-accreditation-body">
                <span>Accreditation Body</span>
                <input
                  id="uni-accreditation-body"
                  type="text"
                  placeholder="e.g. NAAC, UGC, HLC, QAA"
                  disabled={saving}
                  aria-invalid={Boolean(fieldErrors.accreditation_body)}
                  value={fields.accreditation_body}
                  onChange={(e) => updateField('accreditation_body', e.target.value)}
                />
                {fieldErrors.accreditation_body && (
                  <small className="course-field-error">{fieldErrors.accreditation_body}</small>
                )}
              </label>

              <label className="form-field" htmlFor="uni-accreditation-grade">
                <span>Accreditation Grade</span>
                <input
                  id="uni-accreditation-grade"
                  type="text"
                  placeholder="e.g. A+, Grade A, Accredited"
                  disabled={saving}
                  aria-invalid={Boolean(fieldErrors.accreditation_grade)}
                  value={fields.accreditation_grade}
                  onChange={(e) => updateField('accreditation_grade', e.target.value)}
                />
                {fieldErrors.accreditation_grade && (
                  <small className="course-field-error">{fieldErrors.accreditation_grade}</small>
                )}
              </label>

              <label className="form-field field-wide" htmlFor="uni-accreditation-ref">
                <span>Accreditation Reference Number</span>
                <input
                  id="uni-accreditation-ref"
                  type="text"
                  placeholder="Certificate or reference ID"
                  disabled={saving}
                  aria-invalid={Boolean(fieldErrors.accreditation_reference_number)}
                  value={fields.accreditation_reference_number}
                  onChange={(e) => updateField('accreditation_reference_number', e.target.value)}
                />
                {fieldErrors.accreditation_reference_number && (
                  <small className="course-field-error">
                    {fieldErrors.accreditation_reference_number}
                  </small>
                )}
              </label>

              <div className="form-field field-wide">
                <span>Accreditation Certificate Upload (PDF, JPG, PNG — max 10 MB)</span>
                <div className="uni-upload-card">
                  <div className="uni-upload-controls">
                    <label className="secondary-button uni-file-trigger" htmlFor="uni-cert-file">
                      <Upload size={15} />{' '}
                      {effectiveCertUrl ? 'Replace Certificate' : 'Choose Certificate'}
                    </label>
                    <input
                      id="uni-cert-file"
                      className="sr-only"
                      type="file"
                      accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png"
                      disabled={saving}
                      onChange={handleCertSelect}
                    />
                    {certUpload ? (
                      <button
                        type="button"
                        className="remove-record-button"
                        onClick={() => {
                          revokeTrackedUrl(certUpload.previewUrl)
                          setCertUpload(null)
                        }}
                      >
                        <X size={14} /> Clear new selection
                      </button>
                    ) : existingCertUrl && !removeCert ? (
                      <button
                        type="button"
                        className="remove-record-button"
                        onClick={() => setRemoveCert(true)}
                      >
                        <Trash2 size={14} /> Remove existing
                      </button>
                    ) : removeCert && existingCertUrl ? (
                      <button
                        type="button"
                        className="secondary-button compact-button"
                        onClick={() => setRemoveCert(false)}
                      >
                        Restore existing
                      </button>
                    ) : null}
                  </div>

                  {certUpload && (
                    <div className="uni-file-preview-box">
                      {certUpload.isImage ? (
                        <img
                          src={certUpload.previewUrl}
                          alt="New accreditation certificate preview"
                          className="uni-doc-thumb"
                        />
                      ) : (
                        <span className="uni-doc-icon">
                          <FileText size={22} />
                        </span>
                      )}
                      <div className="uni-file-preview-meta">
                        <strong>{certUpload.file.name}</strong>
                        <span>
                          Ready to upload • {formatBytes(certUpload.file.size)}
                        </span>
                      </div>
                      <a
                        href={certUpload.previewUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="subtle-link"
                      >
                        Preview <ExternalLink size={13} />
                      </a>
                    </div>
                  )}

                  {!certUpload && existingCertUrl && !removeCert && (
                    <div className="uni-file-preview-box">
                      {isImagePath(existingCertUrl) ? (
                        <img
                          src={existingCertUrl}
                          alt="Current accreditation certificate"
                          className="uni-doc-thumb"
                        />
                      ) : (
                        <span className="uni-doc-icon">
                          <FileText size={22} />
                        </span>
                      )}
                      <div className="uni-file-preview-meta">
                        <strong>{getFileNameFromUrl(existingCertUrl) || 'Accreditation Certificate'}</strong>
                        <span>Currently uploaded</span>
                      </div>
                      <a
                        href={existingCertUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="subtle-link"
                      >
                        View <ExternalLink size={13} />
                      </a>
                    </div>
                  )}

                  {removeCert && existingCertUrl && !certUpload && (
                    <p className="uni-removed-note">
                      Existing accreditation certificate will be removed when you save changes.
                    </p>
                  )}
                </div>
                {fieldErrors.accreditation_certificate && (
                  <small className="course-field-error">
                    {fieldErrors.accreditation_certificate}
                  </small>
                )}
              </div>
            </div>
          </section>

          {/* Section 5: University Documents and Images */}
          <section className="panel uni-profile-section">
            <div className="uni-section-header">
              <span className="uni-section-icon">
                <ImageIcon size={18} />
              </span>
              <div>
                <h2>5. University Documents and Images</h2>
                <p>Upload your official logo, PDF brochure, and campus photo gallery.</p>
              </div>
            </div>

            <div className="uni-media-edit-grid">
              {/* University Logo Upload */}
              <div className="uni-upload-card">
                <div className="uni-upload-card-head">
                  <strong>University Logo (JPG, PNG — max 5 MB)</strong>
                  <div className="uni-upload-controls">
                    <label className="secondary-button uni-file-trigger" htmlFor="uni-logo-file">
                      <Upload size={15} /> {effectiveLogoUrl ? 'Change Logo' : 'Upload Logo'}
                    </label>
                    <input
                      id="uni-logo-file"
                      className="sr-only"
                      type="file"
                      accept=".jpg,.jpeg,.png,image/jpeg,image/png"
                      disabled={saving}
                      onChange={handleLogoSelect}
                    />
                    {logoUpload ? (
                      <button
                        type="button"
                        className="remove-record-button"
                        onClick={() => {
                          revokeTrackedUrl(logoUpload.previewUrl)
                          setLogoUpload(null)
                        }}
                      >
                        <X size={14} /> Clear
                      </button>
                    ) : existingLogoUrl && !removeLogo ? (
                      <button
                        type="button"
                        className="remove-record-button"
                        onClick={() => setRemoveLogo(true)}
                      >
                        <Trash2 size={14} /> Remove
                      </button>
                    ) : removeLogo && existingLogoUrl ? (
                      <button
                        type="button"
                        className="secondary-button compact-button"
                        onClick={() => setRemoveLogo(false)}
                      >
                        Restore
                      </button>
                    ) : null}
                  </div>
                </div>

                {effectiveLogoUrl ? (
                  <div className="uni-file-preview-box">
                    <img
                      src={effectiveLogoUrl}
                      alt="University logo preview"
                      className="uni-logo-preview-thumb"
                    />
                    <div className="uni-file-preview-meta">
                      <strong>
                        {logoUpload
                          ? logoUpload.file.name
                          : getFileNameFromUrl(existingLogoUrl) || 'Current Logo'}
                      </strong>
                      <span>
                        {logoUpload
                          ? `New logo preview • ${formatBytes(logoUpload.file.size)}`
                          : 'Currently active logo'}
                      </span>
                    </div>
                  </div>
                ) : (
                  <p className="section-empty">
                    {removeLogo
                      ? 'Logo will be removed when you save.'
                      : 'No logo uploaded yet.'}
                  </p>
                )}

                {fieldErrors.logo && (
                  <small className="course-field-error">{fieldErrors.logo}</small>
                )}
              </div>

              {/* University Brochure Upload */}
              <div className="uni-upload-card">
                <div className="uni-upload-card-head">
                  <strong>University Brochure (PDF — max 10 MB)</strong>
                  <div className="uni-upload-controls">
                    <label
                      className="secondary-button uni-file-trigger"
                      htmlFor="uni-brochure-file"
                    >
                      <Upload size={15} />{' '}
                      {effectiveBrochureUrl ? 'Replace Brochure' : 'Upload Brochure'}
                    </label>
                    <input
                      id="uni-brochure-file"
                      className="sr-only"
                      type="file"
                      accept=".pdf,application/pdf"
                      disabled={saving}
                      onChange={handleBrochureSelect}
                    />
                    {brochureUpload ? (
                      <button
                        type="button"
                        className="remove-record-button"
                        onClick={() => {
                          revokeTrackedUrl(brochureUpload.previewUrl)
                          setBrochureUpload(null)
                        }}
                      >
                        <X size={14} /> Clear
                      </button>
                    ) : existingBrochureUrl && !removeBrochure ? (
                      <button
                        type="button"
                        className="remove-record-button"
                        onClick={() => setRemoveBrochure(true)}
                      >
                        <Trash2 size={14} /> Remove
                      </button>
                    ) : removeBrochure && existingBrochureUrl ? (
                      <button
                        type="button"
                        className="secondary-button compact-button"
                        onClick={() => setRemoveBrochure(false)}
                      >
                        Restore
                      </button>
                    ) : null}
                  </div>
                </div>

                {brochureUpload ? (
                  <div className="uni-file-preview-box">
                    <span className="uni-doc-icon">
                      <FileText size={22} />
                    </span>
                    <div className="uni-file-preview-meta">
                      <strong>{brochureUpload.file.name}</strong>
                      <span>Ready to upload • {formatBytes(brochureUpload.file.size)}</span>
                    </div>
                    <a
                      href={brochureUpload.previewUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="subtle-link"
                    >
                      Preview PDF <ExternalLink size={13} />
                    </a>
                  </div>
                ) : existingBrochureUrl && !removeBrochure ? (
                  <div className="uni-file-preview-box">
                    <span className="uni-doc-icon">
                      <FileText size={22} />
                    </span>
                    <div className="uni-file-preview-meta">
                      <strong>
                        {getFileNameFromUrl(existingBrochureUrl) || 'University Brochure.pdf'}
                      </strong>
                      <span>Currently uploaded PDF</span>
                    </div>
                    <a
                      href={existingBrochureUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="subtle-link"
                    >
                      View PDF <ExternalLink size={13} />
                    </a>
                  </div>
                ) : (
                  <p className="section-empty">
                    {removeBrochure
                      ? 'Brochure will be removed when you save.'
                      : 'No brochure uploaded yet.'}
                  </p>
                )}

                {fieldErrors.brochure && (
                  <small className="course-field-error">{fieldErrors.brochure}</small>
                )}
              </div>
            </div>

            {/* Campus Images Upload */}
            <div className="uni-upload-card uni-campus-upload-card">
              <div className="uni-upload-card-head">
                <div>
                  <strong>Campus Images (JPG, PNG — max 5 MB each, up to {MAX_CAMPUS_IMAGES})</strong>
                  <p className="uni-upload-subcopy">
                    Select one or multiple photos to showcase your campus facilities.
                  </p>
                </div>
                <label className="secondary-button uni-file-trigger" htmlFor="uni-campus-files">
                  <Upload size={15} /> Add Campus Images
                </label>
                <input
                  id="uni-campus-files"
                  className="sr-only"
                  type="file"
                  multiple
                  accept=".jpg,.jpeg,.png,image/jpeg,image/png"
                  disabled={saving}
                  onChange={handleCampusSelect}
                />
              </div>

              {fieldErrors.campus_images_upload && (
                <small className="course-field-error">{fieldErrors.campus_images_upload}</small>
              )}

              {(existingCampusImages.length > 0 || campusUploads.length > 0) ? (
                <div className="uni-campus-grid">
                  {existingCampusImages.map((item) => {
                    const markedForRemoval = removeCampusIds.includes(item.id)
                    const imgUrl = resolveMediaUrl(item.image)
                    return (
                      <div
                        key={item.id}
                        className={`uni-campus-card${markedForRemoval ? ' uni-campus-card-removed' : ''}`}
                      >
                        <img
                          src={imgUrl}
                          alt={item.caption || item.filename || 'Campus'}
                          className="uni-campus-img"
                        />
                        <div className="uni-campus-card-footer">
                          <span title={item.filename}>
                            {markedForRemoval ? 'Marked for removal' : item.filename || 'Campus'}
                          </span>
                          <button
                            type="button"
                            className={
                              markedForRemoval
                                ? 'secondary-button compact-button'
                                : 'remove-record-button'
                            }
                            onClick={() => toggleRemoveExistingCampusImage(item.id)}
                          >
                            {markedForRemoval ? 'Undo' : <Trash2 size={13} />}
                          </button>
                        </div>
                      </div>
                    )
                  })}

                  {campusUploads.map((item) => (
                    <div key={item.id} className="uni-campus-card uni-campus-card-new">
                      <img
                        src={item.previewUrl}
                        alt={item.file.name}
                        className="uni-campus-img"
                      />
                      <div className="uni-campus-card-footer">
                        <span title={item.file.name}>New: {item.file.name}</span>
                        <button
                          type="button"
                          className="remove-record-button"
                          aria-label={`Remove ${item.file.name}`}
                          onClick={() => removePendingCampusImage(item.id)}
                        >
                          <X size={13} />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="section-empty">No campus images selected yet.</p>
              )}
            </div>
          </section>

          <div className="panel uni-form-footer">
            <button
              type="button"
              className="secondary-button"
              disabled={saving}
              onClick={handleCancel}
            >
              Cancel
            </button>
            <button type="submit" className="primary-button" disabled={saving}>
              {saving ? (
                <>
                  <LoaderCircle size={16} className="spin" /> Saving Changes…
                </>
              ) : (
                <>
                  Save Changes <Check size={17} />
                </>
              )}
            </button>
          </div>
        </form>
      ) : (
        <div className="uni-profile-view-stack">
          {/* View Mode 1: Institutional Information */}
          <section className="panel uni-profile-section">
            <div className="uni-section-header">
              <span className="uni-section-icon">
                <Building2 size={18} />
              </span>
              <div>
                <h2>1. Institutional Information</h2>
                <p>Official university identity and background details.</p>
              </div>
            </div>

            <div className="info-grid">
              <div className="info-item">
                <span>University Name</span>
                <strong>{university?.name || '—'}</strong>
              </div>
              <div className="info-item">
                <span>Institution Type</span>
                <strong>{university?.institution_type || '—'}</strong>
              </div>
              <div className="info-item">
                <span>Established Year</span>
                <strong>{university?.established_year || '—'}</strong>
              </div>
              <div className="info-item">
                <span>Registration Number</span>
                <strong>{university?.registration_number || '—'}</strong>
              </div>
              <div className="info-item">
                <span>Official Website</span>
                <strong>
                  {university?.website ? (
                    <a
                      href={university.website}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="subtle-link"
                    >
                      {university.website} <ExternalLink size={12} />
                    </a>
                  ) : (
                    '—'
                  )}
                </strong>
              </div>
              <div className="info-item">
                <span>Verification Status</span>
                <strong>{university?.status || 'ACTIVE'}</strong>
              </div>
              <div className="info-item full-span">
                <span>University Description</span>
                <strong>{university?.description || 'No description provided yet.'}</strong>
              </div>
            </div>
          </section>

          {/* View Mode 2: Contact Information */}
          <section className="panel uni-profile-section">
            <div className="uni-section-header">
              <span className="uni-section-icon">
                <Phone size={18} />
              </span>
              <div>
                <h2>2. Contact Information</h2>
                <p>Institutional and admissions contact details.</p>
              </div>
            </div>

            {loginEmail && (
              <div className="uni-info-callout">
                <ShieldCheck size={16} />
                <span>
                  Account login email: <strong>{loginEmail}</strong> (separate from public
                  contact emails).
                </span>
              </div>
            )}

            <div className="info-grid">
              <div className="info-item">
                <span>Official Email</span>
                <strong>{university?.official_email || '—'}</strong>
              </div>
              <div className="info-item">
                <span>Admissions Email</span>
                <strong>{university?.admissions_email || '—'}</strong>
              </div>
              <div className="info-item">
                <span>Contact Number</span>
                <strong>{university?.phone_number || '—'}</strong>
              </div>
              <div className="info-item">
                <span>Admissions Contact Person</span>
                <strong>{university?.admissions_contact_person || '—'}</strong>
              </div>
              <div className="info-item">
                <span>Admissions Contact Number</span>
                <strong>{university?.admissions_contact_number || '—'}</strong>
              </div>
            </div>
          </section>

          {/* View Mode 3: Address Information */}
          <section className="panel uni-profile-section">
            <div className="uni-section-header">
              <span className="uni-section-icon">
                <MapPin size={18} />
              </span>
              <div>
                <h2>3. Address Information</h2>
                <p>Physical location and postal details.</p>
              </div>
            </div>

            <div className="info-grid">
              <div className="info-item">
                <span>Country</span>
                <strong>{university?.country || '—'}</strong>
              </div>
              <div className="info-item">
                <span>State</span>
                <strong>{university?.state || '—'}</strong>
              </div>
              <div className="info-item">
                <span>City</span>
                <strong>{university?.city || '—'}</strong>
              </div>
              <div className="info-item">
                <span>Address Line 1</span>
                <strong>{university?.address_line_1 || '—'}</strong>
              </div>
              <div className="info-item">
                <span>Address Line 2</span>
                <strong>{university?.address_line_2 || '—'}</strong>
              </div>
              <div className="info-item">
                <span>Postal Code</span>
                <strong>{university?.postal_code || '—'}</strong>
              </div>
            </div>
          </section>

          {/* View Mode 4: Accreditation Information */}
          <section className="panel uni-profile-section">
            <div className="uni-section-header">
              <span className="uni-section-icon">
                <Award size={18} />
              </span>
              <div>
                <h2>4. Accreditation Information</h2>
                <p>Recognized accreditation body, grade, and supporting certificate.</p>
              </div>
            </div>

            <div className="info-grid">
              <div className="info-item">
                <span>Accreditation Body</span>
                <strong>{university?.accreditation_body || '—'}</strong>
              </div>
              <div className="info-item">
                <span>Accreditation Grade</span>
                <strong>{university?.accreditation_grade || '—'}</strong>
              </div>
              <div className="info-item">
                <span>Accreditation Reference Number</span>
                <strong>{university?.accreditation_reference_number || '—'}</strong>
              </div>
              <div className="info-item full-span">
                <span>Accreditation Certificate</span>
                {existingCertUrl ? (
                  <div className="uni-file-preview-box">
                    {isImagePath(existingCertUrl) ? (
                      <img
                        src={existingCertUrl}
                        alt="Accreditation Certificate"
                        className="uni-doc-thumb"
                      />
                    ) : (
                      <span className="uni-doc-icon">
                        <FileText size={22} />
                      </span>
                    )}
                    <div className="uni-file-preview-meta">
                      <strong>
                        {getFileNameFromUrl(existingCertUrl) || 'Accreditation Certificate'}
                      </strong>
                      <span>Uploaded document</span>
                    </div>
                    <a
                      href={existingCertUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="secondary-button compact-button"
                    >
                      View Certificate <ExternalLink size={13} />
                    </a>
                  </div>
                ) : (
                  <p className="section-empty">No accreditation certificate uploaded.</p>
                )}
              </div>
            </div>
          </section>

          {/* View Mode 5: University Documents and Images */}
          <section className="panel uni-profile-section">
            <div className="uni-section-header">
              <span className="uni-section-icon">
                <ImageIcon size={18} />
              </span>
              <div>
                <h2>5. University Documents and Images</h2>
                <p>Institutional branding, brochure PDF, and campus photo gallery.</p>
              </div>
            </div>

            <div className="uni-media-view-grid">
              <div className="uni-media-view-item">
                <span className="uni-media-label">University Logo</span>
                {existingLogoUrl ? (
                  <div className="uni-file-preview-box">
                    <img
                      src={existingLogoUrl}
                      alt={`${displayName} logo`}
                      className="uni-logo-preview-thumb"
                    />
                    <div className="uni-file-preview-meta">
                      <strong>{getFileNameFromUrl(existingLogoUrl) || 'University Logo'}</strong>
                      <span>Official institutional logo</span>
                    </div>
                    <a
                      href={existingLogoUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="subtle-link"
                    >
                      Open <ExternalLink size={13} />
                    </a>
                  </div>
                ) : (
                  <p className="section-empty">No university logo uploaded yet.</p>
                )}
              </div>

              <div className="uni-media-view-item">
                <span className="uni-media-label">University Brochure (PDF)</span>
                {existingBrochureUrl ? (
                  <div className="uni-file-preview-box">
                    <span className="uni-doc-icon">
                      <FileText size={22} />
                    </span>
                    <div className="uni-file-preview-meta">
                      <strong>
                        {getFileNameFromUrl(existingBrochureUrl) || 'University Brochure.pdf'}
                      </strong>
                      <span>PDF Prospectus / Brochure</span>
                    </div>
                    <a
                      href={existingBrochureUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="secondary-button compact-button"
                    >
                      View PDF <ExternalLink size={13} />
                    </a>
                  </div>
                ) : (
                  <p className="section-empty">No university brochure uploaded yet.</p>
                )}
              </div>
            </div>

            <div className="uni-campus-view-block">
              <span className="uni-media-label">Campus Images</span>
              {existingCampusImages.length ? (
                <div className="uni-campus-grid">
                  {existingCampusImages.map((item) => {
                    const imgUrl = resolveMediaUrl(item.image)
                    return (
                      <a
                        key={item.id}
                        href={imgUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="uni-campus-card"
                      >
                        <img
                          src={imgUrl}
                          alt={item.caption || item.filename || 'Campus photo'}
                          className="uni-campus-img"
                        />
                        <div className="uni-campus-card-footer">
                          <span title={item.filename}>{item.filename || 'Campus photo'}</span>
                          <ExternalLink size={13} />
                        </div>
                      </a>
                    )
                  })}
                </div>
              ) : (
                <p className="section-empty">No campus images uploaded yet.</p>
              )}
            </div>
          </section>
        </div>
      )}
    </div>
  )
}
