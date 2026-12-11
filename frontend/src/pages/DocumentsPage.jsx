import { useCallback, useEffect, useMemo, useState } from 'react'
import { Download, FileCheck2, Plus, Search, Trash2, Upload } from 'lucide-react'

import { EmptyState, ErrorState, LoadingState } from '../components/Feedback'
import StatusBadge from '../components/StatusBadge'
import { useAuth } from '../context/useAuth'
import { getApplications } from '../services/applicationService'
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
  ['ENGLISH_TEST', 'English Test'],
  ['SECONDARY_EDUCATION', 'Secondary Education'],
  ['TERTIARY_EDUCATION', 'Tertiary Education'],
  ['WORK_EXPERIENCE', 'Work Experience'],
  ['SUPPORTING', 'Supporting Documents'],
  ['ADDITIONAL_SUPPORTING', 'Additional Supporting Documents'],
  ['OTHER', 'Other'],
]

const categoryLabel = Object.fromEntries(CATEGORIES)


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
    { key: 'issuing_country', label: 'Issuing country' },
    { key: 'date_of_birth_on_document', label: 'Date of birth on document', type: 'date' },
    { key: 'document_issue_date', label: 'Issue date', type: 'date' },
    { key: 'document_expiry_date', label: 'Expiry date', type: 'date' },
    // { key: 'is_primary_identity_document', label: 'Primary identity document', type: 'checkbox' },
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
    { key: 'overall_score', label: 'Overall score', type: 'number', step: '0.01' },
    { key: 'listening_score', label: 'Listening score', type: 'number', step: '0.01' },
    { key: 'reading_score', label: 'Reading score', type: 'number', step: '0.01' },
    { key: 'writing_score', label: 'Writing score', type: 'number', step: '0.01' },
    { key: 'speaking_score', label: 'Speaking score', type: 'number', step: '0.01' },
  ],

  SECONDARY_EDUCATION: [
    { key: 'country_of_study', label: 'Country of study' },
    { key: 'school_name', label: 'School name' },
    { key: 'qualification_name', label: 'Qualification' },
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

  TERTIARY_EDUCATION: [
    { key: 'institution_name', label: 'Institution name' },
    { key: 'institution_country', label: 'Institution country' },
    { key: 'qualification_name', label: 'Qualification' },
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
    { key: 'country_of_employment', label: 'Country of employment' },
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

export default function DocumentsPage() {
  const { role } = useAuth()
  const isAgent = role === 'AGENT'

  const [documents, setDocuments] = useState([])
  const [students, setStudents] = useState([])
  const [applications, setApplications] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [actionError, setActionError] = useState('')

  const [search, setSearch] = useState('')
  const [categoryFilter, setCategoryFilter] = useState('ALL')

  const [showUpload, setShowUpload] = useState(false)
  const [studentId, setStudentId] = useState('')
  const [applicationId, setApplicationId] = useState('')
  const [category, setCategory] = useState('IDENTITY')
  const [details, setDetails] = useState({})
  const [documentName, setDocumentName] = useState('')
  const [expiryDate, setExpiryDate] = useState('')
  const [file, setFile] = useState(null)
  const [uploading, setUploading] = useState(false)
  const [busyId, setBusyId] = useState(null)

  const loadAll = useCallback(async ({ silent = false } = {}) => {
    if (!silent) setLoading(true)
    setError('')
    try {
      const [docs, studentList, appList] = await Promise.all([
        getDocuments(),
        isAgent ? getStudents() : Promise.resolve([]),
        isAgent ? getApplications() : Promise.resolve([]),
      ])
      setDocuments(docs)
      setStudents(studentList)
      setApplications(appList)
    } catch (requestError) {
      if (silent) {
        setActionError(requestError.message)
      } else {
        setError(requestError.message)
      }
    } finally {
      if (!silent) setLoading(false)
    }
  }, [isAgent])

  useEffect(() => {
    loadAll()
  }, [loadAll])

  const studentApplications = useMemo(() => {
    if (!studentId) return []
    return applications.filter((app) => String(app.student) === String(studentId))
  }, [applications, studentId])

  const filteredDocuments = useMemo(() => {
    const query = search.trim().toLowerCase()
    return documents.filter((doc) => {
      const matchesCategory = categoryFilter === 'ALL' || doc.document_category === categoryFilter
      const matchesQuery =
        !query ||
        [doc.document_name, doc.original_filename, doc.student_name, doc.application_number]
          .filter(Boolean)
          .join(' ')
          .toLowerCase()
          .includes(query)
      return matchesCategory && matchesQuery
    })
  }, [documents, search, categoryFilter])

  async function handleUpload(event) {
    event.preventDefault()
    if (!file) {
      setActionError('Please choose a PDF, JPG, JPEG, or PNG file to upload.')
      return
    }
    setUploading(true)
    setActionError('')
    const formData = new FormData()
    formData.append('student', studentId)
    if (applicationId) formData.append('application', applicationId)
    formData.append('document_category', category)
    formData.append('document_name', documentName.trim())
    if (expiryDate) formData.append('expiry_date', expiryDate)
    formData.append('document_file', file)
    formData.append('details', JSON.stringify(details))

    try {
      await uploadDocumentWithDetails(formData)
      setStudentId('')
      setApplicationId('')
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

  return (
    <div className="page-stack">
      <section className="page-heading">
        <div>
          <p className="eyebrow">DOCUMENT MANAGEMENT</p>
          <h1>Documents</h1>
          <p className="muted-copy">
            {isAgent
              ? 'Upload student documents (PDF, JPG, PNG up to 10 MB), verify, and attach them to applications.'
              : 'View and download documents uploaded for your profile and applications.'}
          </p>
        </div>
        {isAgent && (
          <button
            className="primary-button"
            type="button"
            onClick={() => {
              setShowUpload((open) => !open)
              setActionError('')
            }}
          >
            <Plus size={17} /> {showUpload ? 'Close Form' : 'Upload Document'}
          </button>
        )}
      </section>

      {actionError && <div className="inline-error" role="alert">{actionError}</div>}

      {isAgent && showUpload && (
        <form className="panel student-form form-container" onSubmit={handleUpload}>
          <div className="panel-heading">
            <h2>Upload Student Document</h2>
          </div>
          <div className="form-grid">
            <label className="form-field" htmlFor="doc-student">
              <span>Student *</span>
              <select
                id="doc-student"
                required
                value={studentId}
                onChange={(e) => {
                  setStudentId(e.target.value)
                  setApplicationId('')
                }}
              >
                <option value="">Choose student</option>
                {students.map((student) => (
                  <option key={student.id} value={student.id}>
                    {[student.first_name, student.last_name].filter(Boolean).join(' ')} (#{student.id})
                  </option>
                ))}
              </select>
            </label>

            <label className="form-field" htmlFor="doc-category">
              <span>Category *</span>
              <select
                id="doc-category"
                required
                value={category}
                onChange={(e) => {
                  setCategory(e.target.value)
                  setDetails({})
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
                  {DOCUMENT_DETAIL_FIELDS[category].map((field) => {
                    const fieldId = `detail-${field.key}`

                    if (field.type === 'checkbox') {
                      return (
                        <label className="form-field" htmlFor={fieldId} key={field.key}>
                          <span>
                            <input
                              id={fieldId}
                              type="checkbox"
                              checked={Boolean(details[field.key])}
                              onChange={(event) =>
                                setDetails((current) => ({
                                  ...current,
                                  [field.key]: event.target.checked,
                                }))
                              }
                            />
                            {' '}{field.label}
                          </span>
                        </label>
                      )
                    }

                    return (
                      <label className="form-field" htmlFor={fieldId} key={field.key}>
                        <span>
                          {field.label}
                          {field.required && <b aria-hidden="true"> *</b>}
                        </span>

                        {field.type === 'select' ? (
                          <select
                            id={fieldId}
                            required={Boolean(field.required)}
                            value={details[field.key] ?? ''}
                            onChange={(event) =>
                              setDetails((current) => ({
                                ...current,
                                [field.key]: event.target.value,
                              }))
                            }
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
                            type={field.type || 'text'}
                            step={field.step}
                            required={Boolean(field.required)}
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
              <span>Document Name *</span>
              <input
                id="doc-name"
                required
                placeholder="e.g. Passport, IELTS Result, Degree Transcript"
                value={documentName}
                onChange={(e) => setDocumentName(e.target.value)}
              />
            </label>

            <label className="form-field" htmlFor="doc-application">
              <span>Attach to Application (optional)</span>
              <select
                id="doc-application"
                disabled={!studentId}
                value={applicationId}
                onChange={(e) => setApplicationId(e.target.value)}
              >
                <option value="">Not attached yet</option>
                {studentApplications.map((app) => (
                  <option key={app.id} value={app.id}>
                    {app.application_number} — {app.course_name || 'Course'}
                  </option>
                ))}
              </select>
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
              <span>Document File (PDF, JPG, PNG · max 10 MB) *</span>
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
              placeholder="Search document name, student, or application…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <select
            aria-label="Filter by category"
            className="toolbar-select"
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
          >
            <option value="ALL">All categories</option>
            {CATEGORIES.map(([value, label]) => (
              <option key={value} value={value}>{label}</option>
            ))}
          </select>
          <span className="result-count">{filteredDocuments.length} records</span>
        </div>

        {filteredDocuments.length ? (
          <div className="table-scroll">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Document</th>
                  <th>Category</th>
                  <th>Student</th>
                  <th>Application</th>
                  <th>Size</th>
                  <th>Status</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredDocuments.map((doc) => (
                  <tr key={doc.id}>
                    <td>
                      <span className="application-cell">
                        <span className="record-avatar record-avatar-blue"><FileCheck2 size={17} /></span>
                        <span>
                          <strong>{doc.document_name}</strong>
                          <small>{doc.original_filename || 'Stored file'}</small>
                        </span>
                      </span>
                    </td>
                    <td>{categoryLabel[doc.document_category] || doc.document_category}</td>
                    <td>{doc.student_name || (doc.student ? `Student #${doc.student}` : '—')}</td>
                    <td>{doc.application_number || '—'}</td>
                    <td>{formatBytes(doc.file_size)}</td>
                    <td><StatusBadge status={doc.verification_status?.toLowerCase()} /></td>
                    <td>
                      <div className="table-actions" style={{ gap: '8px' }}>
                        <a
                          className="secondary-button compact-button"
                          href={getDocumentDownloadUrl(doc.id)}
                          rel="noopener noreferrer"
                          target="_blank"
                        >
                          <Download size={14} /> Download
                        </a>
                        {isAgent && (
                          <>
                            <label
                              className="secondary-button compact-button"
                              style={{ cursor: 'pointer', margin: 0 }}
                            >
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
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <EmptyState
            title={documents.length ? 'No matching documents' : 'No documents uploaded yet'}
            description={
              documents.length
                ? 'Try clearing your search or category filter.'
                : isAgent
                  ? 'Upload your first student document using the button above.'
                  : 'No documents have been uploaded for your profile yet.'
            }
          />
        )}
      </section>
    </div>
  )
}
