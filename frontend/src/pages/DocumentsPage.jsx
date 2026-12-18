import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  BookOpen,
  Briefcase,
  ChevronDown,
  ChevronUp,
  Download,
  Eye,
  FileText,
  FolderOpen,
  GraduationCap,
  Lock,
  MoreHorizontal,
  Plus,
  RefreshCw,
  Search,
  Shield,
  Star,
  Trash2,
  Upload,
} from 'lucide-react'
import { useSearchParams } from 'react-router-dom'

import DocumentPreviewModal from '../components/DocumentPreviewModal'
import { EmptyState, ErrorState, LoadingState } from '../components/Feedback'
import StatusBadge from '../components/StatusBadge'
import { countryOptions } from '../constants/countries'
import { useAuth } from '../context/useAuth'
import {
  deleteDocument,
  getDocumentDownloadUrl,
  getDocuments,
  replaceDocumentFile,
  uploadDocumentWithDetails,
  verifyDocument,
} from '../services/documentService'
import { getStudents } from '../services/studentService'

const CATEGORIES = [
  ['IDENTITY', 'Identity'],
  ['EDUCATION', 'Education'],
  ['ENGLISH_TEST', 'English Test'],
  ['WORK_EXPERIENCE', 'Work Experience'],
  ['SUPPORTING', 'Supporting Documents'],
  ['ADDITIONAL_SUPPORTING', 'Additional Supporting Documents'],
  ['OTHER', 'Other'],
]

const EDUCATION_CATEGORY_VALUES = new Set([
  'EDUCATION',
  'SECONDARY_EDUCATION',
  'TERTIARY_EDUCATION',
])

const EDUCATION_LEVEL_OPTIONS = [
  ['', 'Choose education level'],
  ['SECONDARY', 'Secondary / High School'],
  ['CERTIFICATE', 'Certificate'],
  ['DIPLOMA', 'Diploma'],
  ['UNDERGRADUATE', 'Undergraduate'],
  ['POSTGRADUATE', 'Postgraduate'],
  ['DOCTORAL', 'Doctoral'],
  ['OTHER', 'Other'],
]

const categoryLabel = {
  ...Object.fromEntries(CATEGORIES),
  SECONDARY_EDUCATION: 'Education (Secondary)',
  TERTIARY_EDUCATION: 'Education (Tertiary)',
}

const CATEGORY_META = {
  IDENTITY: { icon: Shield, description: 'Documents related to your identity' },
  EDUCATION: { icon: GraduationCap, description: 'Academic certificates, transcripts, and degrees' },
  ENGLISH_TEST: { icon: BookOpen, description: 'English proficiency test score reports' },
  WORK_EXPERIENCE: { icon: Briefcase, description: 'Employment and experience letters' },
  SUPPORTING: { icon: FileText, description: 'General supporting application files' },
  ADDITIONAL_SUPPORTING: { icon: Star, description: 'Extra supporting statements and references' },
  OTHER: { icon: MoreHorizontal, description: 'Miscellaneous uploaded documents' },
}

function getFileTypeTag(filename) {
  const ext = String(filename || '').split('.').pop()?.toLowerCase() || ''
  if (ext === 'pdf') return 'PDF'
  if (['jpg', 'jpeg', 'png', 'gif', 'webp'].includes(ext)) return 'IMG'
  return 'DOC'
}

function normalizeCategoryKey(categoryValue) {
  if (EDUCATION_CATEGORY_VALUES.has(categoryValue)) return 'EDUCATION'
  return categoryValue
}

const DOCUMENT_DETAIL_FIELDS = {
  IDENTITY: [
    {
      key: 'document_type',
      label: 'Document type',
      type: 'select',
      required: true,
      options: [
        ['PASSPORT', 'Passport'],
        ['NATIONAL_ID', 'National ID'],
        ['BIRTH_CERTIFICATE', 'Birth Certificate'],
        ['OTHER', 'Other'],
      ],
    },
    { key: 'document_number', label: 'Document number', required: true },
    { key: 'full_name_on_document', label: 'Name on document' },
    { key: 'issuing_country', label: 'Issuing country', type: 'select', options: countryOptions },
    { key: 'date_of_birth_on_document', label: 'Date of birth on document', type: 'date' },
    { key: 'document_issue_date', label: 'Issue date', type: 'date' },
    { key: 'document_expiry_date', label: 'Expiry date', type: 'date' },
  ],

  ENGLISH_TEST: [
    {
      key: 'english_test_type',
      label: 'Test type',
      type: 'select',
      required: true,
      options: [
        ['IELTS', 'IELTS'],
        ['PTE', 'PTE Academic'],
        ['TOEFL', 'TOEFL'],
        ['DUOLINGO', 'Duolingo English Test'],
        ['OTHER', 'Other'],
      ],
    },
    { key: 'test_date', label: 'Test date', type: 'date' },
    { key: 'test_registration_reference_number', label: 'Registration reference' },
    { key: 'overall_score', label: 'Overall score', type: 'number', step: '0.01', min: '0' },
    { key: 'listening_score', label: 'Listening score', type: 'number', step: '0.01', min: '0' },
    { key: 'reading_score', label: 'Reading score', type: 'number', step: '0.01', min: '0' },
    { key: 'writing_score', label: 'Writing score', type: 'number', step: '0.01', min: '0' },
    { key: 'speaking_score', label: 'Speaking score', type: 'number', step: '0.01', min: '0' },
  ],

  EDUCATION: [
    {
      key: 'education_level',
      label: 'Education level',
      type: 'select',
      required: true,
      options: EDUCATION_LEVEL_OPTIONS,
    },
    { key: 'country_of_study', label: 'Country of study', type: 'select', options: countryOptions, whenLevel: 'SECONDARY' },
    { key: 'school_name', label: 'School name', required: true, whenLevel: 'SECONDARY' },
    { key: 'institution_name', label: 'Institution name', required: true, whenNotLevel: 'SECONDARY' },
    { key: 'institution_country', label: 'Institution country', type: 'select', options: countryOptions, whenNotLevel: 'SECONDARY' },
    { key: 'qualification_name', label: 'Qualification', required: true },
    { key: 'field_of_study', label: 'Field of study' },
    { key: 'start_date', label: 'Start date', type: 'date' },
    {
      key: 'completed_status',
      label: 'Completed',
      type: 'select',
      options: [
        ['', 'Choose status'],
        ['true', 'Yes'],
        ['false', 'No'],
      ],
    },
    { key: 'completion_date', label: 'Completion date', type: 'date' },
    { key: 'grade_percentage_score', label: 'Percentage / grade' },
    { key: 'gpa_cgpa_final_grade', label: 'GPA / final grade' },
  ],

  WORK_EXPERIENCE: [
    { key: 'employer_company_name', label: 'Employer / company', required: true },
    { key: 'job_title', label: 'Job title', required: true },
    { key: 'country_of_employment', label: 'Country of employment', type: 'select', options: countryOptions },
    { key: 'employment_type', label: 'Employment type' },
    { key: 'start_date', label: 'Start date', type: 'date' },
    { key: 'end_date', label: 'End date', type: 'date' },
    { key: 'currently_employed', label: 'Currently employed', type: 'checkbox' },
  ],
}

function formatBytes(bytes) {
  if (!bytes) return '—'
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`
}

function formatUploadDate(value) {
  if (!value) return '—'
  const parsed = new Date(value)
  if (Number.isNaN(parsed.getTime())) return '—'
  return parsed.toLocaleDateString('en-US', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  })
}

const VALID_CATEGORIES = new Set(CATEGORIES.map(([value]) => value))

const MAX_DOCUMENT_BYTES = 10 * 1024 * 1024
const ALLOWED_DOCUMENT_EXTENSIONS = new Set(['pdf', 'jpg', 'jpeg', 'png'])

const EDITABLE_APPLICATION_STATUSES = new Set(['draft', 'ready', 'more_info'])

export default function DocumentsPage() {
  const { role } = useAuth()
  const [searchParams, setSearchParams] = useSearchParams()
  const isStudent = role === 'STUDENT'
  const isAgency = role === 'AGENT'
  const canUploadOrEdit = isStudent || isAgency

  const initialCategoryParam = normalizeCategoryKey(searchParams.get('category') || '')
  const validInitialCategory = VALID_CATEGORIES.has(initialCategoryParam) ? initialCategoryParam : ''

  const [documents, setDocuments] = useState([])
  const [students, setStudents] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [actionError, setActionError] = useState('')

  const [search, setSearch] = useState('')
  const [categoryFilter, setCategoryFilter] = useState(validInitialCategory || 'IDENTITY')
  const [statusFilter, setStatusFilter] = useState(isAgency ? 'PENDING' : 'ALL')
  const [expandedAccordions, setExpandedAccordions] = useState(() => new Set())

  const [showUpload, setShowUpload] = useState(false)
  const [studentId, setStudentId] = useState('')
  const [category, setCategory] = useState(validInitialCategory || 'IDENTITY')
  const [details, setDetails] = useState({ is_primary_identity_document: true })
  const [documentName, setDocumentName] = useState('')
  const [expiryDate, setExpiryDate] = useState('')
  const [file, setFile] = useState(null)
  const [uploading, setUploading] = useState(false)
  const [busyId, setBusyId] = useState(null)
  const [rejectDocId, setRejectDocId] = useState(null)
  const [rejectComment, setRejectComment] = useState('')
  const [previewDoc, setPreviewDoc] = useState(null)

  const loadAll = useCallback(async ({ silent = false } = {}) => {
    if (!silent) setLoading(true)
    setError('')
    try {
      const [docs, studentList] = await Promise.all([
        getDocuments(),
        isAgency ? getStudents() : Promise.resolve([]),
      ])
      setDocuments(docs)
      setStudents(studentList)
    } catch (requestError) {
      if (silent) {
        setActionError(requestError.message)
      } else {
        setError(requestError.message)
      }
    } finally {
      if (!silent) setLoading(false)
    }
  }, [isAgency])

  useEffect(() => {
    loadAll()
  }, [loadAll])

  const categoryCounts = useMemo(() => {
    const counts = Object.fromEntries(CATEGORIES.map(([key]) => [key, 0]))
    for (const doc of documents) {
      const normalizedKey = normalizeCategoryKey(doc.document_category)
      if (normalizedKey && counts[normalizedKey] !== undefined) {
        counts[normalizedKey] += 1
      }
    }
    return counts
  }, [documents])

  function selectCategoryTab(nextCategory) {
    setCategoryFilter(nextCategory)
    if (nextCategory !== 'ALL') {
      setCategory(nextCategory)
      setDetails(nextCategory === 'IDENTITY' ? { is_primary_identity_document: true } : {})
    }
    if (nextCategory === 'ALL') {
      searchParams.delete('category')
    } else {
      searchParams.set('category', nextCategory)
    }
    setSearchParams(searchParams, { replace: true })
  }

  function openUploadForCategory(targetCategory) {
    const chosen = targetCategory && targetCategory !== 'ALL' ? targetCategory : category
    setCategory(chosen)
    setDetails(chosen === 'IDENTITY' ? { is_primary_identity_document: true } : {})
    setActionError('')
    setShowUpload(true)
  }

  function toggleAccordion(catKey) {
    setExpandedAccordions((current) => {
      const next = new Set(current)
      if (next.has(catKey)) next.delete(catKey)
      else next.add(catKey)
      return next
    })
  }

  const baseFilteredDocuments = useMemo(() => {
    const query = search.trim().toLowerCase()
    return documents.filter((doc) => {
      const matchesStatus = statusFilter === 'ALL' || doc.verification_status === statusFilter
      const matchesQuery =
        !query ||
        [doc.document_name, doc.original_filename, doc.student_name, doc.application_number]
          .filter(Boolean)
          .join(' ')
          .toLowerCase()
          .includes(query)
      return matchesStatus && matchesQuery
    })
  }, [documents, search, statusFilter])

  const filteredByCategory = useMemo(() => {
    const grouped = Object.fromEntries(CATEGORIES.map(([key]) => [key, []]))
    for (const doc of baseFilteredDocuments) {
      const key = normalizeCategoryKey(doc.document_category)
      if (grouped[key]) grouped[key].push(doc)
    }
    return grouped
  }, [baseFilteredDocuments])

  const filteredDocuments = useMemo(() => {
    if (categoryFilter === 'ALL') return baseFilteredDocuments
    return filteredByCategory[categoryFilter] || []
  }, [baseFilteredDocuments, filteredByCategory, categoryFilter])

  async function handleUpload(event) {
    event.preventDefault()
    setActionError('')
    if (isAgency && !studentId) {
      setActionError('Please choose a linked student.')
      return
    }
    const categoryFields = DOCUMENT_DETAIL_FIELDS[category] || []
    for (const field of categoryFields) {
      if (category === 'EDUCATION') {
        if (field.whenLevel && details.education_level !== field.whenLevel) continue
        if (field.whenNotLevel && details.education_level === field.whenNotLevel) continue
      }
      const isConditionallyRequired =
        category === 'IDENTITY' &&
        field.key === 'issuing_country' &&
        details.document_type === 'PASSPORT'
      if ((field.required || isConditionallyRequired) && !String(details[field.key] ?? '').trim()) {
        setActionError(`${field.label} is required.`)
        return
      }
      if (field.type === 'number' && String(details[field.key] ?? '').trim() !== '') {
        if (Number(details[field.key]) < 0) {
          setActionError(`${field.label} cannot be negative.`)
          return
        }
      }
    }
    if (category === 'IDENTITY') {
      const todayIso = new Date().toISOString().slice(0, 10)
      if (details.date_of_birth_on_document && details.date_of_birth_on_document >= todayIso) {
        setActionError('Date of birth on document must be in the past.')
        return
      }
      if (
        details.document_issue_date &&
        details.document_expiry_date &&
        details.document_expiry_date <= details.document_issue_date
      ) {
        setActionError('Document expiry date must be after issue date.')
        return
      }
    }
    if (category === 'ENGLISH_TEST' && details.test_date) {
      const todayIso = new Date().toISOString().slice(0, 10)
      if (details.test_date > todayIso) {
        setActionError('Test date cannot be in the future.')
        return
      }
    }
    if (
      EDUCATION_CATEGORY_VALUES.has(category) &&
      details.start_date &&
      details.completion_date &&
      details.completion_date < details.start_date
    ) {
      setActionError('Completion date cannot be earlier than start date.')
      return
    }
    if (
      category === 'WORK_EXPERIENCE' &&
      !details.currently_employed &&
      details.start_date &&
      details.end_date &&
      details.end_date < details.start_date
    ) {
      setActionError('End date cannot be earlier than start date.')
      return
    }
    if (!documentName.trim()) {
      setActionError('Document name is required.')
      return
    }
    if (!file) {
      setActionError('Please choose a PDF, JPG, JPEG, or PNG file to upload.')
      return
    }
    const ext = file.name.split('.').pop()?.toLowerCase() || ''
    if (!ALLOWED_DOCUMENT_EXTENSIONS.has(ext)) {
      setActionError('Unsupported file format. Upload a PDF, JPG, JPEG, or PNG file.')
      return
    }
    if (file.size > MAX_DOCUMENT_BYTES) {
      setActionError('Document file size cannot exceed 10 MB.')
      return
    }
    setUploading(true)
    const formData = new FormData()
    if (isAgency) formData.append('student', studentId)
    formData.append('document_category', category)
    formData.append('document_name', documentName.trim())
    if (expiryDate) formData.append('expiry_date', expiryDate)
    formData.append('document_file', file)
    formData.append('details', JSON.stringify(details))

    try {
      await uploadDocumentWithDetails(formData)
      setStudentId('')
      setCategory('IDENTITY')
      setDetails({})
      setDocumentName('')
      setExpiryDate('')
      setFile(null)
      setShowUpload(false)
      await loadAll({ silent: true })
    } catch (requestError) {
      setActionError(requestError.message)
    } finally {
      setUploading(false)
    }
  }

  async function handleReplace(docId, selectedFile) {
    if (!selectedFile) return
    setBusyId(`replace-${docId}`)
    setActionError('')
    try {
      await replaceDocumentFile(docId, selectedFile)
      await loadAll({ silent: true })
    } catch (requestError) {
      setActionError(requestError.message)
    } finally {
      setBusyId(null)
    }
  }

  async function handleVerify(docId, status) {
    setBusyId(`verify-${docId}`)
    setActionError('')
    try {
      await verifyDocument(docId, { verification_status: status })
      if (rejectDocId === docId) {
        setRejectDocId(null)
        setRejectComment('')
      }
      await loadAll({ silent: true })
    } catch (requestError) {
      setActionError(requestError.message)
    } finally {
      setBusyId(null)
    }
  }

  async function handleRejectSubmit(event, docId) {
    event.preventDefault()
    if (rejectComment.trim().length < 5) {
      setActionError('Please enter a rejection reason (at least 5 characters).')
      return
    }
    setBusyId(`verify-${docId}`)
    setActionError('')
    try {
      await verifyDocument(docId, {
        verification_status: 'REJECTED',
        review_comments: rejectComment.trim(),
      })
      setRejectDocId(null)
      setRejectComment('')
      await loadAll({ silent: true })
    } catch (requestError) {
      setActionError(requestError.message)
    } finally {
      setBusyId(null)
    }
  }

  async function handleDelete(docId) {
    setBusyId(`del-${docId}`)
    setActionError('')
    try {
      await deleteDocument(docId)
      await loadAll({ silent: true })
    } catch (requestError) {
      setActionError(requestError.message)
    } finally {
      setBusyId(null)
    }
  }

  if (loading) return <LoadingState label="Loading documents…" />
  if (error) return <ErrorState message={error} onRetry={() => loadAll()} />

  function renderDocumentTable(docsList, { showCategoryColumn = false, emptyCategory = 'ALL' } = {}) {
    if (!docsList.length) {
      return (
        <EmptyState
          title={
            emptyCategory !== 'ALL'
              ? `No ${categoryLabel[emptyCategory] || emptyCategory} documents`
              : documents.length
                ? 'No matching documents'
                : 'No documents uploaded yet'
          }
          description={
            documents.length && (search.trim() || statusFilter !== 'ALL')
              ? 'Try clearing your search or status filter, or switch to another category tab.'
              : canUploadOrEdit
                ? `Upload a ${emptyCategory !== 'ALL' ? (categoryLabel[emptyCategory] || '').toLowerCase() : ''} document using the button below.`
                : 'No documents are available in this category yet.'
          }
          action={
            canUploadOrEdit ? (
              <button
                className="primary-button compact-button"
                type="button"
                onClick={() => openUploadForCategory(emptyCategory)}
              >
                <Plus size={15} /> Upload {emptyCategory !== 'ALL' ? (categoryLabel[emptyCategory] || 'Document') : 'Document'}
              </button>
            ) : null
          }
        />
      )
    }

    return (
      <div className="table-scroll">
        <table className="data-table">
          <thead>
            <tr>
              <th>Document Name</th>
              {showCategoryColumn && <th>Category</th>}
              {!isStudent && <th>Student</th>}
              <th>Uploaded On</th>
              <th>Size</th>
              <th>Status</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            {docsList.map((doc) => {
              const isLockedByApplication = Boolean(
                doc.application &&
                  doc.application_status &&
                  !EDITABLE_APPLICATION_STATUSES.has(doc.application_status),
              )
              const fileTag = getFileTypeTag(doc.original_filename || doc.document_name)
              return (
                <tr key={doc.id}>
                  <td>
                    <span className="application-cell">
                      <span className={`doc-file-badge ${fileTag === 'PDF' ? 'is-pdf' : 'is-img'}`}>
                        {fileTag}
                      </span>
                      <span>
                        <strong>{doc.original_filename || doc.document_name}</strong>
                        <small>{doc.document_name}</small>
                      </span>
                    </span>
                  </td>
                  {showCategoryColumn && (
                    <td>
                      <span className="doc-cat-pill">
                        {categoryLabel[doc.document_category] || doc.document_category}
                      </span>
                    </td>
                  )}
                  {!isStudent && (
                    <td>{doc.student_name || (doc.student ? `Student #${doc.student}` : '—')}</td>
                  )}
                  <td>
                    <div>{formatUploadDate(doc.uploaded_at || doc.created_at)}</div>
                    {doc.application_number && (
                      <small style={{ color: '#64748b' }}>App: {doc.application_number}</small>
                    )}
                    {isLockedByApplication && (
                      <div
                        style={{
                          fontSize: '11px',
                          color: '#475569',
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '4px',
                          marginTop: '3px',
                        }}
                        title="Locked while attached to a submitted or reviewed application"
                      >
                        <Lock size={12} /> Locked ({doc.application_status.replaceAll('_', ' ')})
                      </div>
                    )}
                  </td>
                  <td>{formatBytes(doc.file_size)}</td>
                  <td>
                    <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', alignItems: 'center' }}>
                      <span className="status-badge status-ready" style={{ fontSize: '11px' }}>Uploaded</span>
                      <StatusBadge status={doc.verification_status?.toLowerCase()} />
                    </div>
                    {(doc.verified_by_name || doc.verified_by_agency_name) && (
                      <div style={{ fontSize: '11px', color: '#64748b', marginTop: '4px' }}>
                        By: {doc.verified_by_agency_name || doc.verified_by_name || 'Agency'}
                        {doc.verified_by_agency_name && doc.verified_by_name ? ` (${doc.verified_by_name})` : ''}
                      </div>
                    )}
                    {doc.review_comments && (
                      <div style={{ fontSize: '11px', color: '#b91c1c', marginTop: '2px' }}>
                        Note: {doc.review_comments}
                      </div>
                    )}
                  </td>
                  <td>
                    <div className="doc-row-actions">
                      <button
                        type="button"
                        className="secondary-button compact-button"
                        onClick={() => setPreviewDoc(doc)}
                        title="Preview document before downloading"
                      >
                        <Eye size={14} /> View
                      </button>
                      <a
                        className="secondary-button compact-button"
                        href={getDocumentDownloadUrl(doc.id)}
                        rel="noopener noreferrer"
                        target="_blank"
                      >
                        <Download size={14} /> Download
                      </a>
                      {canUploadOrEdit && !isLockedByApplication && (
                        <>
                          <label
                            className="secondary-button compact-button"
                            style={{ cursor: 'pointer', margin: 0 }}
                            title="Replace uploaded file"
                          >
                            <RefreshCw size={13} />
                            {busyId === `replace-${doc.id}` ? 'Replacing…' : 'Replace'}
                            <input
                              accept=".pdf,.jpg,.jpeg,.png"
                              hidden
                              type="file"
                              onChange={(e) => {
                                const nextFile = e.target.files?.[0]
                                e.target.value = ''
                                handleReplace(doc.id, nextFile)
                              }}
                            />
                          </label>
                          <button
                            type="button"
                            className="secondary-button compact-button"
                            disabled={busyId === `del-${doc.id}`}
                            onClick={() => handleDelete(doc.id)}
                            title="Delete document"
                          >
                            <Trash2 size={14} />
                          </button>
                        </>
                      )}
                      {isAgency && !isLockedByApplication && (
                        <>
                          {doc.verification_status !== 'VERIFIED' && (
                            <button
                              type="button"
                              className="secondary-button compact-button"
                              disabled={busyId === `verify-${doc.id}`}
                              onClick={() => handleVerify(doc.id, 'VERIFIED')}
                            >
                              Verify
                            </button>
                          )}
                          {doc.verification_status !== 'REJECTED' && (
                            <button
                              type="button"
                              className="secondary-button compact-button"
                              disabled={busyId === `verify-${doc.id}`}
                              onClick={() => {
                                setRejectDocId(doc.id)
                                setRejectComment('')
                                setActionError('')
                              }}
                            >
                              Reject
                            </button>
                          )}
                        </>
                      )}
                    </div>
                    {isAgency && !isLockedByApplication && rejectDocId === doc.id && (
                      <form
                        onSubmit={(e) => handleRejectSubmit(e, doc.id)}
                        style={{ display: 'flex', gap: '6px', marginTop: '8px', flexWrap: 'wrap' }}
                      >
                        <input
                          aria-label={`Rejection reason for ${doc.document_name}`}
                          required
                          minLength={5}
                          placeholder="Rejection reason (min 5 chars)"
                          value={rejectComment}
                          onChange={(e) => setRejectComment(e.target.value)}
                          style={{ flex: '1 1 180px' }}
                        />
                        <button
                          type="submit"
                          className="primary-button compact-button"
                          disabled={busyId === `verify-${doc.id}`}
                        >
                          {busyId === `verify-${doc.id}` ? 'Saving…' : 'Confirm Reject'}
                        </button>
                        <button
                          type="button"
                          className="secondary-button compact-button"
                          onClick={() => {
                            setRejectDocId(null)
                            setRejectComment('')
                          }}
                        >
                          Cancel
                        </button>
                      </form>
                    )}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    )
  }

  return (
    <div className="page-stack">
      <section className="page-heading">
        <div>
          <p className="eyebrow">DOCUMENT MANAGEMENT</p>
          <h1>
            {isAgency
              ? 'Document Verification Queue'
              : categoryFilter === 'ALL'
                ? 'Documents'
                : `${categoryLabel[categoryFilter] || categoryFilter} Documents`}
          </h1>
          <p className="muted-copy">
            {isStudent
              ? 'View, preview, upload, replace, and manage your uploaded documents across categories.'
              : isAgency
                ? 'Review, verify, or reject documents uploaded by your linked students.'
                : 'View and download documents attached to visible applications.'}
          </p>
        </div>
        {canUploadOrEdit && (
          <button
            className="primary-button"
            type="button"
            onClick={() => {
              setShowUpload((open) => {
                const nextOpen = !open
                if (nextOpen && categoryFilter !== 'ALL') {
                  setCategory(categoryFilter)
                  setDetails(categoryFilter === 'IDENTITY' ? { is_primary_identity_document: true } : {})
                }
                return nextOpen
              })
              setActionError('')
            }}
          >
            <Plus size={17} /> {showUpload ? 'Close Form' : 'Upload Document'}
          </button>
        )}
      </section>

      {actionError && <div className="inline-error" role="alert">{actionError}</div>}

      {canUploadOrEdit && showUpload && (
        <form className="panel student-form form-container" noValidate onSubmit={handleUpload}>
          <div className="panel-heading">
            <h2>Upload Document</h2>
          </div>
          <div className="form-grid">
            {isAgency && (
              <label className="form-field" htmlFor="doc-student">
                <span>Linked Student <b>*</b></span>
                <select
                  id="doc-student"
                  required
                  value={studentId}
                  onChange={(e) => setStudentId(e.target.value)}
                >
                  <option value="">Choose linked student</option>
                  {students.map((student) => (
                    <option key={student.id} value={student.id}>
                      {[student.first_name, student.last_name].filter(Boolean).join(' ')} (#{student.id})
                    </option>
                  ))}
                </select>
              </label>
            )}

            <label className="form-field" htmlFor="doc-category">
              <span>Category <b>*</b></span>
              <select
                id="doc-category"
                required
                value={category}
                onChange={(e) => {
                  const nextCat = e.target.value
                  setCategory(nextCat)
                  setDetails(nextCat === 'IDENTITY' ? { is_primary_identity_document: true } : {})
                }}
              >
                {CATEGORIES.map(([value, label]) => (
                  <option key={value} value={value}>{label}</option>
                ))}
              </select>
            </label>

            {DOCUMENT_DETAIL_FIELDS[category] ? (
              <section style={{ gridColumn: '1 / -1' }}>
                <div className="form-section-heading">
                  <h3>{categoryLabel[category]} details</h3>
                  <p className="muted-copy">
                    Enter the information related to the selected document.
                  </p>
                </div>

                <div className="form-grid">
                  {DOCUMENT_DETAIL_FIELDS[category]
                    .filter((field) => {
                      if (category !== 'EDUCATION') return true
                      if (field.whenLevel && details.education_level !== field.whenLevel) return false
                      if (field.whenNotLevel && details.education_level === field.whenNotLevel) return false
                      return true
                    })
                    .map((field) => {
                    const fieldId = `detail-${field.key}`

                    if (field.type === 'checkbox') {
                      return (
                        <label className="form-field" htmlFor={fieldId} key={field.key}>
                          <span>
                            <input
                              id={fieldId}
                              type="checkbox"
                              checked={Boolean(details[field.key])}
                              onChange={(event) => {
                                const checked = event.target.checked
                                setDetails((current) => ({
                                  ...current,
                                  [field.key]: checked,
                                  ...(field.key === 'currently_employed' && checked ? { end_date: '' } : {}),
                                }))
                              }}
                            />
                            {' '}{field.label}
                          </span>
                        </label>
                      )
                    }

                    const isConditionallyRequired =
                      category === 'IDENTITY' &&
                      field.key === 'issuing_country' &&
                      details.document_type === 'PASSPORT'
                    const isRequiredField = Boolean(field.required) || isConditionallyRequired
                    const isDisabled =
                      category === 'WORK_EXPERIENCE' &&
                      field.key === 'end_date' &&
                      Boolean(details.currently_employed)

                    return (
                      <label className="form-field" htmlFor={fieldId} key={field.key}>
                        <span>
                          {field.label}
                          {isRequiredField && <b aria-hidden="true"> *</b>}
                        </span>

                        {field.type === 'select' ? (
                          <select
                            id={fieldId}
                            disabled={isDisabled}
                            required={isRequiredField}
                            value={details[field.key] ?? ''}
                            onChange={(event) => {
                              const nextValue = event.target.value
                              setDetails((current) => {
                                if (category === 'EDUCATION' && field.key === 'education_level') {
                                  const next = { ...current, education_level: nextValue }
                                  if (nextValue === 'SECONDARY') {
                                    delete next.institution_name
                                    delete next.institution_country
                                  } else {
                                    delete next.school_name
                                    delete next.country_of_study
                                  }
                                  return next
                                }
                                return { ...current, [field.key]: nextValue }
                              })
                            }}
                          >
                            {!field.options.some(([value]) => value === '') && (
                              <option value="">Choose an option</option>
                            )}

                            {field.options.map(([value, label]) => (
                              <option key={value} value={value}>
                                {label}
                              </option>
                            ))}
                          </select>
                        ) : (
                          <input
                            id={fieldId}
                            disabled={isDisabled}
                            min={field.min}
                            type={field.type || 'text'}
                            step={field.step}
                            required={isRequiredField}
                            value={details[field.key] ?? ''}
                            onChange={(event) =>
                              setDetails((current) => ({
                                ...current,
                                [field.key]: event.target.value,
                              }))
                            }
                          />
                        )}
                      </label>
                    )
                  })}
                </div>
              </section>
            ) : (
              <p className="muted-copy" style={{ gridColumn: '1 / -1' }}>
                No additional structured details are required for this category.
              </p>
            )}

            <label className="form-field" htmlFor="doc-name">
              <span>Document Name <b>*</b></span>
              <input
                id="doc-name"
                required
                placeholder="e.g. Passport, IELTS Result, Degree Transcript"
                value={documentName}
                onChange={(e) => setDocumentName(e.target.value)}
              />
            </label>

            <label className="form-field" htmlFor="doc-expiry">
              <span>Expiry Date (optional)</span>
              <input
                id="doc-expiry"
                type="date"
                value={expiryDate}
                onChange={(e) => setExpiryDate(e.target.value)}
              />
            </label>

            <label className="form-field" htmlFor="doc-file">
              <span>Document File (PDF, JPG, PNG · max 10 MB) <b>*</b></span>
              <input
                id="doc-file"
                accept=".pdf,.jpg,.jpeg,.png"
                required
                type="file"
                onChange={(e) => setFile(e.target.files?.[0] || null)}
              />
            </label>

            {category === 'IDENTITY' && (
              <label
                className="form-field"
                htmlFor="primary-identity-document"
                style={{
                  gridColumn: '1 / -1',
                  display: 'flex',
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: '10px',
                }}
              >
                <input
                  id="primary-identity-document"
                  type="checkbox"
                  checked={Boolean(details.is_primary_identity_document)}
                  onChange={(event) =>
                    setDetails((current) => ({
                      ...current,
                      is_primary_identity_document: event.target.checked,
                    }))
                  }
                  style={{ width: 'auto' }}
                />
                <span>Make this the student's primary identity document</span>
              </label>
            )}
          </div>
          <div className="form-actions">
            <button
              className="secondary-button"
              type="button"
              onClick={() => setShowUpload(false)}
            >
              Cancel
            </button>
            <button className="primary-button" disabled={uploading} type="submit">
              <Upload size={16} /> {uploading ? 'Uploading…' : 'Upload Document'}
            </button>
          </div>
        </form>
      )}

      <section className="panel list-panel">
        <div className="list-toolbar">
          <div className="search-field">
            <Search size={18} />
            <input
              aria-label="Search documents"
              placeholder="Search documents by name…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <select
            aria-label="Filter by verification status"
            className="toolbar-select"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
          >
            <option value="ALL">All Statuses</option>
            <option value="PENDING">Pending verification</option>
            <option value="VERIFIED">Verified</option>
            <option value="REJECTED">Rejected</option>
          </select>
          <span className="result-count">{filteredDocuments.length} records</span>
        </div>

        <div
          className="doc-tabs-bar"
          role="tablist"
          aria-label="Document category tabs"
        >
          {CATEGORIES.map(([value, label]) => {
            const TabIcon = CATEGORY_META[value]?.icon || FileText
            return (
              <button
                key={value}
                type="button"
                role="tab"
                aria-selected={categoryFilter === value}
                className={`doc-tab-btn${categoryFilter === value ? ' active' : ''}`}
                onClick={() => selectCategoryTab(value)}
              >
                <TabIcon size={15} />
                <span>{label} ({categoryCounts[value] || 0})</span>
              </button>
            )
          })}
          <button
            type="button"
            role="tab"
            aria-selected={categoryFilter === 'ALL'}
            className={`doc-tab-btn${categoryFilter === 'ALL' ? ' active' : ''}`}
            onClick={() => selectCategoryTab('ALL')}
          >
            <FolderOpen size={15} />
            <span>All ({documents.length})</span>
          </button>
        </div>

        {categoryFilter === 'ALL' ? (
          renderDocumentTable(filteredDocuments, { showCategoryColumn: true, emptyCategory: 'ALL' })
        ) : (
          <div className="doc-category-card">
            <div className="doc-category-card-head">
              <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                {(() => {
                  const ActiveIcon = CATEGORY_META[categoryFilter]?.icon || FileText
                  return (
                    <span className="doc-cat-icon-box">
                      <ActiveIcon size={18} />
                    </span>
                  )
                })()}
                <div>
                  <h2 style={{ margin: 0, fontSize: '16px' }}>
                    {categoryLabel[categoryFilter] || categoryFilter} Documents
                  </h2>
                  <p className="muted-copy" style={{ margin: 0, fontSize: '13px' }}>
                    {CATEGORY_META[categoryFilter]?.description || 'Uploaded documents in this category'}
                  </p>
                </div>
              </div>
              <div style={{ display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' }}>
                <span className="doc-count-pill">
                  {filteredDocuments.length} {filteredDocuments.length === 1 ? 'Document' : 'Documents'}
                </span>
                {canUploadOrEdit && (
                  <button
                    className="secondary-button compact-button"
                    type="button"
                    onClick={() => openUploadForCategory(categoryFilter)}
                  >
                    <Plus size={14} /> Upload {categoryLabel[categoryFilter]}
                  </button>
                )}
              </div>
            </div>
            {renderDocumentTable(filteredDocuments, {
              showCategoryColumn: false,
              emptyCategory: categoryFilter,
            })}
          </div>
        )}
      </section>

      {categoryFilter !== 'ALL' && (
        <div className="doc-accordion-stack">
          {CATEGORIES.filter(([value]) => value !== categoryFilter).map(([value, label]) => {
            const CatIcon = CATEGORY_META[value]?.icon || FileText
            const docsInCat = filteredByCategory[value] || []
            const isExpanded = expandedAccordions.has(value)
            return (
              <section className="panel doc-accordion-item" key={value}>
                <button
                  type="button"
                  className="doc-accordion-trigger"
                  aria-expanded={isExpanded}
                  onClick={() => toggleAccordion(value)}
                >
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: '10px' }}>
                    <CatIcon size={17} color="#475569" />
                    <strong>{label} Documents</strong>
                    <span className="doc-count-pill">{categoryCounts[value] || 0}</span>
                  </span>
                  {isExpanded ? <ChevronUp size={18} /> : <ChevronDown size={18} />}
                </button>
                {isExpanded && (
                  <div className="doc-accordion-body">
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px', gap: '8px', flexWrap: 'wrap' }}>
                      <span className="muted-copy" style={{ fontSize: '13px' }}>
                        {CATEGORY_META[value]?.description}
                      </span>
                      {canUploadOrEdit && (
                        <button
                          type="button"
                          className="secondary-button compact-button"
                          onClick={() => openUploadForCategory(value)}
                        >
                          <Plus size={14} /> Upload {label}
                        </button>
                      )}
                    </div>
                    {renderDocumentTable(docsInCat, { showCategoryColumn: false, emptyCategory: value })}
                  </div>
                )}
              </section>
            )
          })}
        </div>
      )}

      <DocumentPreviewModal
        doc={previewDoc}
        categoryName={previewDoc ? (categoryLabel[previewDoc.document_category] || previewDoc.document_category) : ''}
        onClose={() => setPreviewDoc(null)}
      />
    </div>
  )
}