import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  CheckCircle2,
  Clock3,
  Download,
  Eye,
  FileText,
  FolderOpen,
  Lock,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Trash2,
  Upload,
  X,
  XCircle,
} from 'lucide-react'
import { useSearchParams } from 'react-router-dom'

import AgencyDocumentWorkspace from '../components/AgencyDocumentWorkspace'
import DocumentDetailFieldsGrid from '../components/DocumentDetailFieldsGrid'
import DocumentPreviewModal from '../components/DocumentPreviewModal'
import { EmptyState, ErrorState, LoadingState, SuccessBanner } from '../components/Feedback'
import StatusBadge from '../components/StatusBadge'
import {
  CATEGORIES,
  categoryLabel,
  normalizeCategoryKey,
  validateDocumentDetailsAndFile,
} from '../constants/documentFields'
import { useAuth } from '../context/useAuth'
import {
  deleteDocument,
  getDocumentDownloadUrl,
  getDocuments,
  replaceDocumentFile,
  uploadDocumentWithDetails,
  verifyDocument,
} from '../services/documentService'
import { useSyncedError } from '../utils/alertBus'

const VALID_CATEGORIES = new Set(CATEGORIES.map(([value]) => value))
const EDITABLE_APPLICATION_STATUSES = new Set(['draft', 'ready', 'more_info'])
const PAGE_SIZE = 10

function getFileTypeTag(filename) {
  const ext = String(filename || '').split('.').pop()?.toLowerCase() || ''
  if (ext === 'pdf') return 'PDF'
  if (['jpg', 'jpeg', 'png', 'gif', 'webp'].includes(ext)) return 'IMG'
  return 'DOC'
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

export default function DocumentsPage() {
  const { role } = useAuth()
  const [searchParams, setSearchParams] = useSearchParams()
  const isStudent = role === 'STUDENT'
  const isAgency = role === 'AGENT'
  const canUploadOrEdit = isStudent

  const initialCategoryParam = normalizeCategoryKey(searchParams.get('category') || '')
  const validInitialCategory = VALID_CATEGORIES.has(initialCategoryParam) ? initialCategoryParam : ''

  const [documents, setDocuments] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [actionError, setActionError] = useState('')
  const [actionSuccess, setActionSuccess] = useState('')

  useSyncedError(actionError, { title: 'Document action error' })

  const [search, setSearch] = useState('')
  const [categoryFilter, setCategoryFilter] = useState(validInitialCategory || 'ALL')
  const [statusFilter, setStatusFilter] = useState('ALL')
  const [page, setPage] = useState(1)

  const [showUpload, setShowUpload] = useState(false)
  const [category, setCategory] = useState(validInitialCategory || 'IDENTITY')
  const [details, setDetails] = useState({})
  const [documentName, setDocumentName] = useState('')
  const [expiryDate, setExpiryDate] = useState('')
  const [file, setFile] = useState(null)
  const [uploading, setUploading] = useState(false)
  const [busyId, setBusyId] = useState(null)
  const [confirmDeleteId, setConfirmDeleteId] = useState(null)
  const [previewDoc, setPreviewDoc] = useState(null)

  const loadAll = useCallback(async ({ silent = false } = {}) => {
    if (!silent) setLoading(true)
    setError('')
    try {
      const docs = await getDocuments()
      setDocuments(docs)
    } catch (requestError) {
      if (silent) {
        setActionError(requestError.message)
      } else {
        setError(requestError.message)
      }
    } finally {
      if (!silent) setLoading(false)
    }
  }, [])

  useEffect(() => {
    loadAll()
  }, [loadAll])

  const statusCounts = useMemo(() => {
    const counts = { ALL: documents.length, VERIFIED: 0, PENDING: 0, REJECTED: 0 }
    for (const doc of documents) {
      if (doc.verification_status === 'VERIFIED') counts.VERIFIED += 1
      else if (doc.verification_status === 'PENDING') counts.PENDING += 1
      else if (doc.verification_status === 'REJECTED') counts.REJECTED += 1
    }
    return counts
  }, [documents])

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

  function updateCategoryFilter(nextCategory) {
    setCategoryFilter(nextCategory)
    setPage(1)
    if (nextCategory !== 'ALL') {
      setCategory(nextCategory)
      setDetails({})
      searchParams.set('category', nextCategory)
    } else {
      searchParams.delete('category')
    }
    setSearchParams(searchParams, { replace: true })
  }

  function resetFilters() {
    setSearch('')
    setStatusFilter('ALL')
    updateCategoryFilter('ALL')
  }

  const filteredDocuments = useMemo(() => {
    const query = search.trim().toLowerCase()
    return documents.filter((doc) => {
      const normalizedCat = normalizeCategoryKey(doc.document_category)
      const matchesCategory = categoryFilter === 'ALL' || normalizedCat === categoryFilter
      const matchesStatus = statusFilter === 'ALL' || doc.verification_status === statusFilter
      const matchesQuery =
        !query ||
        [
          doc.document_name,
          doc.original_filename,
          doc.student_name,
          doc.application_number,
          categoryLabel[doc.document_category],
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase()
          .includes(query)
      return matchesCategory && matchesStatus && matchesQuery
    })
  }, [documents, categoryFilter, statusFilter, search])

  const totalPages = Math.max(1, Math.ceil(filteredDocuments.length / PAGE_SIZE))
  const currentPage = Math.min(page, totalPages)
  const visibleDocuments = filteredDocuments.slice(
    (currentPage - 1) * PAGE_SIZE,
    currentPage * PAGE_SIZE,
  )
  const hasActiveFilters = Boolean(search.trim()) || categoryFilter !== 'ALL' || statusFilter !== 'ALL'

  async function handleUpload(event) {
    event.preventDefault()
    setActionError('')
    setActionSuccess('')
    if (!canUploadOrEdit) {
      setActionError('Only students can upload documents.')
      return
    }
    const validationError = validateDocumentDetailsAndFile({
      category,
      details,
      documentName,
      file,
    })
    if (validationError) {
      setActionError(validationError)
      return
    }
    setUploading(true)
    const formData = new FormData()
    formData.append('document_category', category)
    formData.append('document_name', documentName.trim())
    if (expiryDate) formData.append('expiry_date', expiryDate)
    formData.append('document_file', file)
    formData.append('details', JSON.stringify(details))

    try {
      await uploadDocumentWithDetails(formData)
      setDetails({})
      setDocumentName('')
      setExpiryDate('')
      setFile(null)
      setShowUpload(false)
      setActionSuccess('Document uploaded successfully.')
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
    setActionSuccess('')
    try {
      await replaceDocumentFile(docId, selectedFile)
      setActionSuccess('Document file replaced and queued for verification.')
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
      return true
    } catch (requestError) {
      setActionError(requestError.message)
      return false
    } finally {
      setBusyId(null)
    }
  }

  async function handleRejectWithReason(docId, reason) {
    if (!reason || reason.trim().length < 5) {
      setActionError('Please enter a rejection reason (at least 5 characters).')
      return false
    }
    setBusyId(`verify-${docId}`)
    setActionError('')
    try {
      await verifyDocument(docId, {
        verification_status: 'REJECTED',
        review_comments: reason.trim(),
      })
      await loadAll({ silent: true })
      return true
    } catch (requestError) {
      setActionError(requestError.message)
      return false
    } finally {
      setBusyId(null)
    }
  }

  async function handleDelete(docId) {
    setBusyId(`del-${docId}`)
    setActionError('')
    setActionSuccess('')
    try {
      await deleteDocument(docId)
      setConfirmDeleteId(null)
      setActionSuccess('Document deleted.')
      await loadAll({ silent: true })
    } catch (requestError) {
      setActionError(requestError.message)
    } finally {
      setBusyId(null)
    }
  }

  if (loading) return <LoadingState label="Loading documents…" />
  if (error) return <ErrorState message={error} onRetry={() => loadAll()} />

  if (isAgency) {
    return (
      <>
        <AgencyDocumentWorkspace
          documents={documents}
          busyId={busyId}
          actionError={actionError}
          onClearError={() => setActionError('')}
          onVerify={handleVerify}
          onReject={handleRejectWithReason}
          onOpenFullPreview={(doc) => setPreviewDoc(doc)}
        />
        <DocumentPreviewModal
          doc={previewDoc}
          categoryName={previewDoc ? (categoryLabel[previewDoc.document_category] || previewDoc.document_category) : ''}
          onClose={() => setPreviewDoc(null)}
        />
      </>
    )
  }

  return (
    <div className="page-stack">
      <section className="page-heading">
        <div>
          <p className="eyebrow">DOCUMENT MANAGEMENT</p>
          <h1>{isStudent ? 'My Documents' : 'Documents'}</h1>
          <p className="muted-copy">
            {isStudent
              ? 'Upload, filter, preview, and manage your verification documents in one place.'
              : 'Filter, preview, and download documents attached to visible applications.'}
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
                  setDetails({})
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

      <section className="stat-grid" aria-label="Document status summary">
        {[
          { key: 'ALL', label: 'All Documents', count: statusCounts.ALL, hint: 'Total uploaded files', icon: FolderOpen },
          { key: 'VERIFIED', label: 'Verified', count: statusCounts.VERIFIED, hint: 'Approved by agency', icon: CheckCircle2 },
          { key: 'PENDING', label: 'Pending Review', count: statusCounts.PENDING, hint: 'Awaiting verification', icon: Clock3 },
          { key: 'REJECTED', label: 'Rejected', count: statusCounts.REJECTED, hint: 'Needs replacement', icon: XCircle },
        ].map((item) => {
          const CardIcon = item.icon
          const isSelected = statusFilter === item.key
          return (
            <button
              key={item.key}
              type="button"
              className={`stat-card stat-card-link doc-summary-btn${isSelected ? ' is-selected' : ''}`}
              onClick={() => {
                setStatusFilter(item.key)
                setPage(1)
              }}
            >
              <div className="stat-icon"><CardIcon size={20} /></div>
              <div className="stat-card-copy">
                <span>{item.label}</span>
                <strong>{item.count}</strong>
                <small>{item.hint}</small>
              </div>
            </button>
          )
        })}
      </section>

      {actionError && <div className="inline-error" role="alert">{actionError}</div>}
      <SuccessBanner message={actionSuccess} onDismiss={() => setActionSuccess('')} />

      {canUploadOrEdit && showUpload && (
        <form className="panel student-form form-container" noValidate onSubmit={handleUpload}>
          <div className="panel-heading">
            <div>
              <h2>Upload Document</h2>
              <p>Choose the document category, enter required details, and attach a PDF, JPG, or PNG file.</p>
            </div>
          </div>
          <div className="form-grid">
            <label className="form-field" htmlFor="doc-category">
              <span>Category <b>*</b></span>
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

            <DocumentDetailFieldsGrid
              category={category}
              details={details}
              setDetails={setDetails}
            />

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
        <div className="list-toolbar doc-filter-toolbar">
          <div className="search-field">
            <Search size={18} />
            <input
              aria-label="Search documents"
              placeholder="Search document name, file name, or application #…"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value)
                setPage(1)
              }}
            />
            {search && (
              <button
                type="button"
                className="search-clear-btn"
                aria-label="Clear search"
                onClick={() => {
                  setSearch('')
                  setPage(1)
                }}
              >
                <X size={14} />
              </button>
            )}
          </div>

          <select
            aria-label="Filter by category"
            className="toolbar-select"
            value={categoryFilter}
            onChange={(e) => updateCategoryFilter(e.target.value)}
          >
            <option value="ALL">All Categories ({documents.length})</option>
            {CATEGORIES.map(([value, label]) => (
              <option key={value} value={value}>
                {label} ({categoryCounts[value] || 0})
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by verification status"
            className="toolbar-select"
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value)
              setPage(1)
            }}
          >
            <option value="ALL">All Statuses</option>
            <option value="PENDING">Pending verification ({statusCounts.PENDING})</option>
            <option value="VERIFIED">Verified ({statusCounts.VERIFIED})</option>
            <option value="REJECTED">Rejected ({statusCounts.REJECTED})</option>
          </select>

          {hasActiveFilters && (
            <button
              type="button"
              className="secondary-button compact-button"
              onClick={resetFilters}
            >
              <RotateCcw size={14} /> Reset
            </button>
          )}

          <span className="result-count">
            {filteredDocuments.length} of {documents.length}
          </span>
        </div>

        {visibleDocuments.length ? (
          <>
            <div className="table-scroll">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Document</th>
                    <th>Category</th>
                    {!isStudent && <th>Student</th>}
                    <th>Uploaded</th>
                    <th>Size</th>
                    <th>Status</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {visibleDocuments.map((doc) => {
                    const isLockedByApplication = Boolean(
                      doc.application &&
                        doc.application_status &&
                        !EDITABLE_APPLICATION_STATUSES.has(doc.application_status),
                    )
                    const fileTag = getFileTypeTag(doc.original_filename || doc.document_name)
                    const normalizedCat = normalizeCategoryKey(doc.document_category)
                    return (
                      <tr key={doc.id}>
                        <td>
                          <span className="application-cell">
                            <span className={`doc-file-badge ${fileTag === 'PDF' ? 'is-pdf' : 'is-img'}`}>
                              {fileTag}
                            </span>
                            <span>
                              <strong>{doc.document_name}</strong>
                              <small>{doc.original_filename || 'Uploaded file'}</small>
                            </span>
                          </span>
                        </td>
                        <td>
                          <span className="doc-cat-pill">
                            {categoryLabel[normalizedCat] || categoryLabel[doc.document_category] || doc.document_category}
                          </span>
                        </td>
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
                                fontSize: '11.5px',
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
                          <StatusBadge status={doc.verification_status?.toLowerCase()} />
                          {(doc.verified_by_name || doc.verified_by_agency_name) && (
                            <div style={{ fontSize: '11.5px', color: '#64748b', marginTop: '4px' }}>
                              By: {doc.verified_by_agency_name || doc.verified_by_name || 'Agency'}
                            </div>
                          )}
                          {doc.review_comments && (
                            <div style={{ fontSize: '11.5px', color: '#b91c1c', marginTop: '2px' }}>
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
                              title="Preview document"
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
                                {confirmDeleteId === doc.id ? (
                                  <div style={{ display: 'inline-flex', gap: '6px', alignItems: 'center' }}>
                                    <button
                                      type="button"
                                      className="secondary-button compact-button"
                                      onClick={() => setConfirmDeleteId(null)}
                                    >
                                      Cancel
                                    </button>
                                    <button
                                      type="button"
                                      className="primary-button compact-button"
                                      style={{ background: '#dc2626' }}
                                      disabled={busyId === `del-${doc.id}`}
                                      onClick={() => handleDelete(doc.id)}
                                    >
                                      {busyId === `del-${doc.id}` ? 'Deleting…' : 'Delete'}
                                    </button>
                                  </div>
                                ) : (
                                  <button
                                    type="button"
                                    className="icon-danger-button"
                                    onClick={() => setConfirmDeleteId(doc.id)}
                                    aria-label={`Delete ${doc.document_name}`}
                                    title="Delete document"
                                  >
                                    <Trash2 size={14} />
                                  </button>
                                )}
                              </>
                            )}
                          </div>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>

            {totalPages > 1 && (
              <div className="pagination">
                <span>Page {currentPage} of {totalPages}</span>
                <div>
                  <button
                    type="button"
                    className="secondary-button"
                    disabled={currentPage === 1}
                    onClick={() => setPage(currentPage - 1)}
                  >
                    Previous
                  </button>
                  <button
                    type="button"
                    className="secondary-button"
                    disabled={currentPage === totalPages}
                    onClick={() => setPage(currentPage + 1)}
                  >
                    Next
                  </button>
                </div>
              </div>
            )}
          </>
        ) : (
          <EmptyState
            icon={FileText}
            title={hasActiveFilters ? 'No matching documents' : 'No documents uploaded yet'}
            description={
              hasActiveFilters
                ? 'Try clearing your search, category, or status filter.'
                : canUploadOrEdit
                  ? 'Upload your identity, education, or supporting documents to get started.'
                  : 'No documents are available to your account yet.'
            }
            action={
              hasActiveFilters ? (
                <button type="button" className="secondary-button" onClick={resetFilters}>
                  <RotateCcw size={14} /> Reset filters
                </button>
              ) : canUploadOrEdit ? (
                <button
                  type="button"
                  className="primary-button"
                  onClick={() => setShowUpload(true)}
                >
                  <Plus size={16} /> Upload Document
                </button>
              ) : null
            }
          />
        )}
      </section>

      <DocumentPreviewModal
        doc={previewDoc}
        categoryName={previewDoc ? (categoryLabel[previewDoc.document_category] || previewDoc.document_category) : ''}
        onClose={() => setPreviewDoc(null)}
      />
    </div>
  )
}
