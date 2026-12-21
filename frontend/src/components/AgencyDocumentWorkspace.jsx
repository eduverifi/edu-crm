import { Fragment, useMemo, useState } from 'react'
import {
  CheckCircle2,
  Download,
  Eye,
  FileText,
  Layers,
  Lock,
  RotateCcw,
  Search,
  Users,
  X,
  XCircle,
} from 'lucide-react'
import { Link } from 'react-router-dom'

import { EmptyState } from './Feedback'
import StatusBadge from './StatusBadge'
import { CATEGORIES, categoryLabel, normalizeCategoryKey } from '../constants/documentFields'
import { getDocumentDownloadUrl } from '../services/documentService'

const EDITABLE_APPLICATION_STATUSES = new Set(['draft', 'ready', 'more_info'])
const PAGE_SIZE = 10

const QUICK_REJECT_REASONS = [
  'Blurry or unreadable scan',
  'Incomplete or cropped document pages',
  'Expired document — upload valid copy',
  'Details do not match student profile',
]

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

function formatDate(value) {
  if (!value) return '—'
  const parsed = new Date(value)
  if (Number.isNaN(parsed.getTime())) return '—'
  return parsed.toLocaleDateString('en-US', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  })
}

export default function AgencyDocumentWorkspace({
  documents,
  busyId,
  actionError,
  onClearError,
  onVerify,
  onReject,
  onOpenFullPreview,
}) {
  const [search, setSearch] = useState('')
  const [studentFilter, setStudentFilter] = useState('ALL')
  const [categoryFilter, setCategoryFilter] = useState('ALL')
  const [statusFilter, setStatusFilter] = useState('PENDING')
  const [groupBy, setGroupBy] = useState('LIST')
  const [page, setPage] = useState(1)

  const [rejectingDocId, setRejectingDocId] = useState(null)
  const [rejectComment, setRejectComment] = useState('')

  const statusCounts = useMemo(() => {
    const counts = { PENDING: 0, VERIFIED: 0, REJECTED: 0, ALL: documents.length }
    for (const doc of documents) {
      if (doc.verification_status === 'PENDING') counts.PENDING += 1
      else if (doc.verification_status === 'VERIFIED') counts.VERIFIED += 1
      else if (doc.verification_status === 'REJECTED') counts.REJECTED += 1
    }
    return counts
  }, [documents])

  const studentOptions = useMemo(() => {
    const byStudent = new Map()
    for (const doc of documents) {
      if (!doc.student) continue
      const key = String(doc.student)
      if (!byStudent.has(key)) {
        byStudent.set(key, {
          id: key,
          name: doc.student_name || `Student #${key}`,
          total: 0,
          pending: 0,
        })
      }
      const entry = byStudent.get(key)
      entry.total += 1
      if (doc.verification_status === 'PENDING') entry.pending += 1
    }
    return [...byStudent.values()].sort((a, b) => a.name.localeCompare(b.name))
  }, [documents])

  const filteredDocuments = useMemo(() => {
    const query = search.trim().toLowerCase()
    return documents.filter((doc) => {
      if (statusFilter !== 'ALL' && doc.verification_status !== statusFilter) return false
      if (studentFilter !== 'ALL' && String(doc.student) !== studentFilter) return false
      if (categoryFilter !== 'ALL' && normalizeCategoryKey(doc.document_category) !== categoryFilter) {
        return false
      }
      if (!query) return true
      return [
        doc.document_name,
        doc.original_filename,
        doc.student_name,
        doc.application_number,
        doc.identity_type,
        doc.education_qualification,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()
        .includes(query)
    })
  }, [documents, statusFilter, studentFilter, categoryFilter, search])

  const groupedByStudent = useMemo(() => {
    const groups = new Map()
    for (const doc of filteredDocuments) {
      const key = doc.student ? String(doc.student) : 'unassigned'
      if (!groups.has(key)) {
        groups.set(key, {
          studentId: doc.student,
          studentName: doc.student_name || (doc.student ? `Student #${doc.student}` : 'Student'),
          docs: [],
          pending: 0,
        })
      }
      const group = groups.get(key)
      group.docs.push(doc)
      if (doc.verification_status === 'PENDING') group.pending += 1
    }
    return [...groups.values()]
  }, [filteredDocuments])

  const totalPages = Math.max(1, Math.ceil(filteredDocuments.length / PAGE_SIZE))
  const currentPage = Math.min(page, totalPages)
  const visibleDocuments = filteredDocuments.slice(
    (currentPage - 1) * PAGE_SIZE,
    currentPage * PAGE_SIZE,
  )

  const hasActiveFilters =
    Boolean(search.trim()) ||
    studentFilter !== 'ALL' ||
    categoryFilter !== 'ALL' ||
    statusFilter !== 'ALL'

  function resetAllFilters() {
    setSearch('')
    setStudentFilter('ALL')
    setCategoryFilter('ALL')
    setStatusFilter('ALL')
    setPage(1)
  }

  async function handleVerifyRow(docId) {
    setRejectingDocId(null)
    setRejectComment('')
    await onVerify(docId, 'VERIFIED')
  }

  async function handleRejectSubmit(event, docId) {
    event.preventDefault()
    const ok = await onReject(docId, rejectComment)
    if (ok) {
      setRejectingDocId(null)
      setRejectComment('')
    }
  }

  function renderDocumentRows(docsList, { showStudentCol = true } = {}) {
    const colSpan = showStudentCol ? 6 : 5
    return docsList.map((doc) => {
      const fileTag = getFileTypeTag(doc.original_filename || doc.document_name)
      const isLocked = Boolean(
        doc.application &&
          doc.application_status &&
          !EDITABLE_APPLICATION_STATUSES.has(doc.application_status),
      )
      const isBusy = busyId === `verify-${doc.id}`
      const isRejecting = rejectingDocId === doc.id

      return (
        <Fragment key={doc.id}>
          <tr>
            <td>
              <span className="application-cell">
                <span className={`doc-file-badge ${fileTag === 'PDF' ? 'is-pdf' : 'is-img'}`}>
                  {fileTag}
                </span>
                <span>
                  <strong>{doc.document_name}</strong>
                  <small>
                    {doc.original_filename || 'Uploaded file'}
                    {doc.file_size ? ` · ${formatBytes(doc.file_size)}` : ''}
                  </small>
                </span>
              </span>
            </td>
            {showStudentCol && (
              <td>
                {doc.student ? (
                  <Link className="subtle-link" to={`/students/${doc.student}`}>
                    {doc.student_name || `Student #${doc.student}`}
                  </Link>
                ) : (
                  doc.student_name || '—'
                )}
              </td>
            )}
            <td>
              <span className="doc-cat-pill">
                {categoryLabel[doc.document_category] || doc.document_category}
              </span>
            </td>
            <td>
              <div>{formatDate(doc.uploaded_at || doc.created_at)}</div>
              {doc.application ? (
                <small style={{ color: '#64748b' }}>
                  <Link className="subtle-link" style={{ fontSize: '11.5px' }} to={`/applications/${doc.application}`}>
                    {doc.application_number || `App #${doc.application}`}
                  </Link>
                </small>
              ) : (
                <small style={{ color: '#64748b' }}>Profile vault</small>
              )}
              {isLocked && (
                <div
                  style={{
                    fontSize: '11px',
                    color: '#475569',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '4px',
                    marginTop: '3px',
                  }}
                >
                  <Lock size={11} /> Locked
                </div>
              )}
            </td>
            <td>
              <StatusBadge status={doc.verification_status?.toLowerCase()} />
              {(doc.verified_by_agency_name || doc.verified_by_name) && (
                <div style={{ fontSize: '11.5px', color: '#64748b', marginTop: '4px' }}>
                  By: {doc.verified_by_agency_name || doc.verified_by_name}
                </div>
              )}
              {doc.review_comments && (
                <div style={{ fontSize: '11.5px', color: '#b91c1c', marginTop: '2px', whiteSpace: 'normal', maxWidth: '220px' }}>
                  Note: {doc.review_comments}
                </div>
              )}
            </td>
            <td>
              <div className="doc-row-actions">
                <button
                  type="button"
                  className="secondary-button compact-button"
                  onClick={() => onOpenFullPreview(doc)}
                  title="Preview document"
                >
                  <Eye size={14} /> View
                </button>
                <a
                  className="secondary-button compact-button"
                  href={getDocumentDownloadUrl(doc.id)}
                  rel="noopener noreferrer"
                  target="_blank"
                  title="Download file"
                >
                  <Download size={14} />
                </a>
                {!isLocked && doc.verification_status !== 'VERIFIED' && (
                  <button
                    type="button"
                    className="primary-button compact-button"
                    disabled={isBusy}
                    onClick={() => handleVerifyRow(doc.id)}
                  >
                    <CheckCircle2 size={14} /> {isBusy ? 'Saving…' : 'Verify'}
                  </button>
                )}
                {!isLocked && doc.verification_status !== 'REJECTED' && (
                  <button
                    type="button"
                    className="secondary-button compact-button agency-reject-trigger"
                    disabled={isBusy}
                    onClick={() => {
                      setRejectingDocId((curr) => (curr === doc.id ? null : doc.id))
                      setRejectComment('')
                      onClearError?.()
                    }}
                  >
                    <XCircle size={14} /> Reject
                  </button>
                )}
              </div>
            </td>
          </tr>
          {isRejecting && !isLocked && (
            <tr>
              <td colSpan={colSpan} style={{ background: '#fef2f2', padding: '14px 16px' }}>
                <form
                  className="agency-reject-form"
                  style={{ border: 0, padding: 0, background: 'transparent' }}
                  onSubmit={(e) => handleRejectSubmit(e, doc.id)}
                >
                  <div className="agency-reject-chips">
                    <span style={{ fontSize: '12px', color: '#7f1d1d', fontWeight: 600 }}>
                      Quick reasons:
                    </span>
                    {QUICK_REJECT_REASONS.map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        className="agency-chip-btn"
                        onClick={() => setRejectComment(preset)}
                      >
                        {preset}
                      </button>
                    ))}
                  </div>
                  <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                    <input
                      aria-label={`Rejection reason for ${doc.document_name}`}
                      className="toolbar-select"
                      required
                      minLength={5}
                      placeholder="Enter clear rejection reason for the student (min 5 characters)…"
                      value={rejectComment}
                      onChange={(e) => setRejectComment(e.target.value)}
                      style={{ flex: '1 1 280px' }}
                    />
                    <button
                      type="submit"
                      className="primary-button compact-button agency-confirm-reject-btn"
                      disabled={isBusy}
                    >
                      {isBusy ? 'Saving…' : 'Confirm Reject'}
                    </button>
                    <button
                      type="button"
                      className="secondary-button compact-button"
                      onClick={() => {
                        setRejectingDocId(null)
                        setRejectComment('')
                      }}
                    >
                      Cancel
                    </button>
                  </div>
                </form>
              </td>
            </tr>
          )}
        </Fragment>
      )
    })
  }

  return (
    <div className="page-stack">
      <section className="page-heading">
        <div>
          <p className="eyebrow">DOCUMENT VERIFICATION</p>
          <h1>Document Verification Queue</h1>
          <p className="muted-copy">
            Filter linked student documents, preview files cleanly, and verify or request corrections.
          </p>
        </div>
      </section>

      {actionError && (
        <div className="inline-error" role="alert">
          {actionError}
        </div>
      )}

      <section className="panel list-panel">
        <div className="app-status-tabs-row" role="tablist" aria-label="Verification status tabs">
          {[
            ['PENDING', 'Pending'],
            ['VERIFIED', 'Verified'],
            ['REJECTED', 'Rejected'],
            ['ALL', 'All Documents'],
          ].map(([key, label]) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={statusFilter === key}
              className={`status-pill-btn${statusFilter === key ? ' active' : ''}`}
              onClick={() => {
                setStatusFilter(key)
                setPage(1)
              }}
            >
              {label} ({statusCounts[key]})
            </button>
          ))}
        </div>

        <div className="list-toolbar doc-filter-toolbar">
          <div className="search-field">
            <Search size={18} />
            <input
              aria-label="Search linked student documents"
              placeholder="Search student, document name, file name, or APP #…"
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
            aria-label="Filter by linked student"
            className="toolbar-select"
            value={studentFilter}
            onChange={(e) => {
              setStudentFilter(e.target.value)
              setPage(1)
            }}
          >
            <option value="ALL">All Students ({studentOptions.length})</option>
            {studentOptions.map((student) => (
              <option key={student.id} value={student.id}>
                {student.name}
                {student.pending ? ` (${student.pending} pending)` : ` (${student.total})`}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by category"
            className="toolbar-select"
            value={categoryFilter}
            onChange={(e) => {
              setCategoryFilter(e.target.value)
              setPage(1)
            }}
          >
            <option value="ALL">All Categories</option>
            {CATEGORIES.map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>

          <div className="agency-doc-mode-toggle" role="group" aria-label="List grouping mode">
            <button
              type="button"
              className={`agency-mode-btn${groupBy === 'LIST' ? ' active' : ''}`}
              onClick={() => setGroupBy('LIST')}
            >
              <Layers size={14} /> Table
            </button>
            <button
              type="button"
              className={`agency-mode-btn${groupBy === 'STUDENT' ? ' active' : ''}`}
              onClick={() => setGroupBy('STUDENT')}
            >
              <Users size={14} /> By Student
            </button>
          </div>

          {hasActiveFilters && (
            <button
              type="button"
              className="secondary-button compact-button"
              onClick={resetAllFilters}
            >
              <RotateCcw size={14} /> Reset
            </button>
          )}

          <span className="result-count">
            {filteredDocuments.length} of {documents.length}
          </span>
        </div>

        {!filteredDocuments.length ? (
          <EmptyState
            icon={FileText}
            title={
              statusFilter === 'PENDING' && statusCounts.PENDING === 0 && documents.length > 0
                ? 'All caught up — no pending documents'
                : 'No matching documents'
            }
            description={
              statusFilter === 'PENDING' && statusCounts.PENDING === 0 && documents.length > 0
                ? 'Every uploaded document from your linked students has already been reviewed.'
                : 'Adjust or reset your search and filters to view other documents.'
            }
            action={
              hasActiveFilters ? (
                <button
                  type="button"
                  className="secondary-button"
                  onClick={resetAllFilters}
                >
                  <RotateCcw size={14} /> Show All Documents ({documents.length})
                </button>
              ) : null
            }
          />
        ) : groupBy === 'STUDENT' ? (
          <div style={{ display: 'grid', gap: '14px', padding: '16px' }}>
            {groupedByStudent.map((group) => (
              <div
                key={group.studentId || group.studentName}
                style={{
                  border: '1px solid #e2e8f0',
                  borderRadius: '10px',
                  overflow: 'hidden',
                  background: '#ffffff',
                }}
              >
                <div className="doc-student-group-head">
                  {group.studentId ? (
                    <Link className="subtle-link" to={`/students/${group.studentId}`}>
                      {group.studentName}
                    </Link>
                  ) : (
                    <strong>{group.studentName}</strong>
                  )}
                  <span>
                    {group.pending} pending · {group.docs.length} total
                  </span>
                </div>
                <div className="table-scroll">
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>Document</th>
                        <th>Category</th>
                        <th>Uploaded</th>
                        <th>Status</th>
                        <th>Actions</th>
                      </tr>
                    </thead>
                    <tbody>{renderDocumentRows(group.docs, { showStudentCol: false })}</tbody>
                  </table>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <>
            <div className="table-scroll">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Document</th>
                    <th>Student</th>
                    <th>Category</th>
                    <th>Uploaded</th>
                    <th>Status</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>{renderDocumentRows(visibleDocuments, { showStudentCol: true })}</tbody>
              </table>
            </div>

            {totalPages > 1 && (
              <div className="pagination">
                <span>
                  Page {currentPage} of {totalPages}
                </span>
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
        )}
      </section>
    </div>
  )
}
