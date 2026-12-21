import { useEffect, useMemo, useState } from 'react'
import {
  ArrowRight,
  CheckCircle2,
  Download,
  ExternalLink,
  FileText,
  FolderCheck,
  GraduationCap,
  Layers,
  Lock,
  Maximize2,
  RotateCcw,
  Search,
  ShieldCheck,
  User,
  Users,
  X,
  XCircle,
} from 'lucide-react'
import { Link } from 'react-router-dom'

import { EmptyState, LoadingState } from './Feedback'
import StatusBadge from './StatusBadge'
import { CATEGORIES, categoryLabel, normalizeCategoryKey } from '../constants/documentFields'
import {
  fetchDocumentPreviewBlob,
  getDocumentDownloadUrl,
  getDocumentPreviewUrl,
} from '../services/documentService'

const EDITABLE_APPLICATION_STATUSES = new Set(['draft', 'ready', 'more_info'])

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

function getFileExtension(filename) {
  if (!filename) return ''
  const parts = String(filename).split('.')
  return parts.length > 1 ? parts.pop().toLowerCase() : ''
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
  const [groupBy, setGroupBy] = useState('QUEUE')
  const [selectedDocId, setSelectedDocId] = useState(null)

  const [rejectingDocId, setRejectingDocId] = useState(null)
  const [rejectComment, setRejectComment] = useState('')

  const [previewState, setPreviewState] = useState({
    docId: null,
    blobUrl: '',
    contentType: '',
    error: '',
  })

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
          verified: 0,
        })
      }
      const group = groups.get(key)
      group.docs.push(doc)
      if (doc.verification_status === 'PENDING') group.pending += 1
      if (doc.verification_status === 'VERIFIED') group.verified += 1
    }
    return [...groups.values()]
  }, [filteredDocuments])

  const activeDoc = useMemo(() => {
    if (!filteredDocuments.length) return null
    return filteredDocuments.find((doc) => doc.id === selectedDocId) || filteredDocuments[0]
  }, [filteredDocuments, selectedDocId])

  const activeDocId = activeDoc?.id || null

  useEffect(() => {
    if (!activeDocId) return undefined
    let active = true
    let createdUrl = ''

    fetchDocumentPreviewBlob(activeDocId)
      .then(({ blobUrl, contentType }) => {
        if (!active) {
          URL.revokeObjectURL(blobUrl)
          return
        }
        createdUrl = blobUrl
        setPreviewState({
          docId: activeDocId,
          blobUrl,
          contentType,
          error: '',
        })
      })
      .catch((requestError) => {
        if (!active) return
        setPreviewState({
          docId: activeDocId,
          blobUrl: '',
          contentType: '',
          error: requestError.message || 'Could not load inline document preview.',
        })
      })

    return () => {
      active = false
      if (createdUrl) URL.revokeObjectURL(createdUrl)
    }
  }, [activeDocId])

  const nextPendingDoc = useMemo(
    () =>
      filteredDocuments.find(
        (doc) => doc.verification_status === 'PENDING' && doc.id !== activeDocId,
      ) ||
      documents.find((doc) => doc.verification_status === 'PENDING' && doc.id !== activeDocId) ||
      null,
    [filteredDocuments, documents, activeDocId],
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
  }

  async function handleVerifyActive(docId) {
    setRejectingDocId(null)
    setRejectComment('')
    const upcomingPending = filteredDocuments.find(
      (doc) => doc.verification_status === 'PENDING' && doc.id !== docId,
    )
    const ok = await onVerify(docId, 'VERIFIED')
    if (ok && upcomingPending && statusFilter === 'PENDING') {
      setSelectedDocId(upcomingPending.id)
    }
  }

  async function handleRejectActive(event, docId) {
    event.preventDefault()
    const upcomingPending = filteredDocuments.find(
      (doc) => doc.verification_status === 'PENDING' && doc.id !== docId,
    )
    const ok = await onReject(docId, rejectComment)
    if (ok) {
      setRejectingDocId(null)
      setRejectComment('')
      if (upcomingPending && statusFilter === 'PENDING') {
        setSelectedDocId(upcomingPending.id)
      }
    }
  }

  const isPreviewLoading = Boolean(activeDocId && previewState.docId !== activeDocId)
  const activeExt = getFileExtension(activeDoc?.original_filename || activeDoc?.document_name)
  const activeMime = String(previewState.contentType || '').toLowerCase()
  const activeIsImage =
    activeMime.startsWith('image/') || ['jpg', 'jpeg', 'png', 'gif', 'webp'].includes(activeExt)
  const activeIsPdf = activeMime.includes('pdf') || activeExt === 'pdf'
  const activeIsLocked = Boolean(
    activeDoc?.application &&
      activeDoc?.application_status &&
      !EDITABLE_APPLICATION_STATUSES.has(activeDoc.application_status),
  )

  function renderQueueCard(doc) {
    const isSelected = activeDoc?.id === doc.id
    const fileTag = getFileTypeTag(doc.original_filename || doc.document_name)
    const isLocked = Boolean(
      doc.application &&
        doc.application_status &&
        !EDITABLE_APPLICATION_STATUSES.has(doc.application_status),
    )

    return (
      <button
        key={doc.id}
        type="button"
        className={`agency-doc-item${isSelected ? ' is-active' : ''}`}
        onClick={() => {
          setSelectedDocId(doc.id)
          if (rejectingDocId && rejectingDocId !== doc.id) {
            setRejectingDocId(null)
            setRejectComment('')
          }
          onClearError?.()
        }}
      >
        <span className={`doc-file-badge ${fileTag === 'PDF' ? 'is-pdf' : 'is-img'}`}>
          {fileTag}
        </span>
        <div className="agency-doc-item-body">
          <div className="agency-doc-item-top">
            <strong>{doc.document_name}</strong>
            <StatusBadge status={doc.verification_status?.toLowerCase()} />
          </div>
          <div className="agency-doc-item-file">
            {doc.original_filename || 'Uploaded document'}
          </div>
          <div className="agency-doc-item-meta">
            <span>
              <User size={12} /> {doc.student_name || `Student #${doc.student}`}
            </span>
            <span className="agency-doc-mini-pill">
              {categoryLabel[doc.document_category] || doc.document_category}
            </span>
            {doc.application_number && (
              <span className="agency-doc-mini-pill is-app">{doc.application_number}</span>
            )}
            {isLocked && (
              <span className="agency-doc-mini-pill is-lock">
                <Lock size={11} /> Locked
              </span>
            )}
          </div>
        </div>
      </button>
    )
  }

  return (
    <div className="page-stack">
      <section className="page-heading">
        <div>
          <p className="eyebrow">AGENCY VERIFICATION DESK</p>
          <h1>Document Verification Queue</h1>
          <p className="muted-copy">
            Preview student-uploaded documents side-by-side, verify authentic records, or send clear
            rejection feedback. Only students can upload or replace files.
          </p>
        </div>
        {nextPendingDoc && (
          <button
            type="button"
            className="primary-button"
            onClick={() => {
              setStatusFilter('PENDING')
              setSelectedDocId(nextPendingDoc.id)
              setRejectingDocId(null)
            }}
          >
            Jump to Next Pending ({statusCounts.PENDING}) <ArrowRight size={16} />
          </button>
        )}
      </section>

      <section className="agency-doc-kpi-grid" aria-label="Verification status summary">
        {[
          {
            key: 'PENDING',
            label: 'Pending Review',
            count: statusCounts.PENDING,
            hint: 'Awaiting your check',
            tone: 'is-amber',
            icon: ShieldCheck,
          },
          {
            key: 'VERIFIED',
            label: 'Verified',
            count: statusCounts.VERIFIED,
            hint: 'Ready for applications',
            tone: 'is-green',
            icon: CheckCircle2,
          },
          {
            key: 'REJECTED',
            label: 'Rejected',
            count: statusCounts.REJECTED,
            hint: 'Waiting for student re-upload',
            tone: 'is-red',
            icon: XCircle,
          },
          {
            key: 'ALL',
            label: 'All Linked Docs',
            count: statusCounts.ALL,
            hint: 'Across linked students',
            tone: 'is-blue',
            icon: FolderCheck,
          },
        ].map((card) => {
          const CardIcon = card.icon
          const active = statusFilter === card.key
          return (
            <button
              key={card.key}
              type="button"
              className={`agency-doc-kpi-card ${card.tone}${active ? ' is-selected' : ''}`}
              onClick={() => setStatusFilter(card.key)}
            >
              <div className="agency-doc-kpi-head">
                <span>{card.label}</span>
                <CardIcon size={18} />
              </div>
              <strong>{card.count}</strong>
              <small>{card.hint}</small>
            </button>
          )
        })}
      </section>

      {actionError && (
        <div className="inline-error" role="alert">
          {actionError}
        </div>
      )}

      <section className="panel agency-doc-toolbar-panel">
        <div className="agency-doc-toolbar">
          <div className="search-field" style={{ flex: '1 1 240px' }}>
            <Search size={18} />
            <input
              aria-label="Search linked student documents"
              placeholder="Search student, document name, filename, or APP #…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            {search && (
              <button
                type="button"
                className="search-clear-btn"
                aria-label="Clear search"
                onClick={() => setSearch('')}
              >
                <X size={14} />
              </button>
            )}
          </div>

          <select
            aria-label="Filter by linked student"
            className="toolbar-select"
            value={studentFilter}
            onChange={(e) => setStudentFilter(e.target.value)}
          >
            <option value="ALL">All Students ({studentOptions.length})</option>
            {studentOptions.map((student) => (
              <option key={student.id} value={student.id}>
                {student.name}
                {student.pending ? ` · ${student.pending} pending` : ` · ${student.total} docs`}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by category"
            className="toolbar-select"
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
          >
            <option value="ALL">All Categories</option>
            {CATEGORIES.map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by verification status"
            className="toolbar-select"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
          >
            <option value="ALL">All Statuses ({statusCounts.ALL})</option>
            <option value="PENDING">Pending ({statusCounts.PENDING})</option>
            <option value="VERIFIED">Verified ({statusCounts.VERIFIED})</option>
            <option value="REJECTED">Rejected ({statusCounts.REJECTED})</option>
          </select>

          <div className="agency-doc-mode-toggle" role="group" aria-label="List grouping mode">
            <button
              type="button"
              className={`agency-mode-btn${groupBy === 'QUEUE' ? ' active' : ''}`}
              onClick={() => setGroupBy('QUEUE')}
            >
              <Layers size={14} /> Queue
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
        </div>
      </section>

      {!filteredDocuments.length ? (
        <section className="panel">
          <EmptyState
            title={
              statusFilter === 'PENDING' && statusCounts.PENDING === 0 && documents.length > 0
                ? 'All caught up — no pending documents!'
                : 'No matching student documents'
            }
            description={
              statusFilter === 'PENDING' && statusCounts.PENDING === 0 && documents.length > 0
                ? 'Every uploaded document from your linked students has already been reviewed.'
                : 'Try adjusting your search or filters to view other documents.'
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
        </section>
      ) : (
        <div className="agency-doc-workbench">
          {/* Left Queue / Student Folder List */}
          <aside className="panel agency-doc-queue-pane">
            <div className="agency-doc-pane-head">
              <div>
                <strong>
                  {groupBy === 'STUDENT' ? 'Student Folders' : 'Verification Queue'}
                </strong>
                <p className="muted-copy" style={{ margin: 0, fontSize: '12px' }}>
                  {filteredDocuments.length}{' '}
                  {filteredDocuments.length === 1 ? 'document' : 'documents'} shown
                </p>
              </div>
              {hasActiveFilters && (
                <button
                  type="button"
                  className="subtle-link"
                  style={{ background: 'none', border: 0, cursor: 'pointer' }}
                  onClick={resetAllFilters}
                >
                  Reset filters
                </button>
              )}
            </div>

            <div className="agency-doc-list-scroll">
              {groupBy === 'STUDENT'
                ? groupedByStudent.map((group) => (
                    <div className="agency-doc-student-group" key={group.studentId || group.studentName}>
                      <div className="agency-doc-student-head">
                        <div>
                          {group.studentId ? (
                            <Link className="subtle-link" to={`/students/${group.studentId}`}>
                              {group.studentName}
                            </Link>
                          ) : (
                            <strong>{group.studentName}</strong>
                          )}
                          <span className="muted-copy" style={{ fontSize: '12px', marginLeft: '8px' }}>
                            {group.pending} pending · {group.docs.length} total
                          </span>
                        </div>
                      </div>
                      <div className="agency-doc-group-items">
                        {group.docs.map((doc) => renderQueueCard(doc))}
                      </div>
                    </div>
                  ))
                : filteredDocuments.map((doc) => renderQueueCard(doc))}
            </div>
          </aside>

          {/* Right Inspector & Live Preview Panel */}
          <section className="panel agency-doc-inspector" aria-label="Document review panel">
            {activeDoc && (
              <>
                <div className="agency-doc-inspector-head">
                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                      <span className="doc-cat-pill">
                        {categoryLabel[activeDoc.document_category] || activeDoc.document_category}
                      </span>
                      <StatusBadge status={activeDoc.verification_status?.toLowerCase()} />
                      {activeIsLocked && (
                        <span className="agency-doc-mini-pill is-lock">
                          <Lock size={12} /> Locked ({activeDoc.application_status.replaceAll('_', ' ')})
                        </span>
                      )}
                    </div>
                    <h2 style={{ margin: '8px 0 2px' }}>{activeDoc.document_name}</h2>
                    <p className="muted-copy" style={{ margin: 0, fontSize: '13px' }}>
                      Uploaded by{' '}
                      {activeDoc.student ? (
                        <Link className="subtle-link" to={`/students/${activeDoc.student}`}>
                          {activeDoc.student_name || `Student #${activeDoc.student}`}
                        </Link>
                      ) : (
                        <strong>{activeDoc.student_name || 'Student'}</strong>
                      )}
                      {' · '}
                      {formatDate(activeDoc.uploaded_at || activeDoc.created_at)}
                      {activeDoc.file_size ? ` · ${formatBytes(activeDoc.file_size)}` : ''}
                    </p>
                  </div>

                  <div className="doc-row-actions">
                    <button
                      type="button"
                      className="secondary-button compact-button"
                      onClick={() => onOpenFullPreview(activeDoc)}
                      title="Expand full-screen preview"
                    >
                      <Maximize2 size={14} /> Expand
                    </button>
                    <a
                      className="secondary-button compact-button"
                      href={getDocumentPreviewUrl(activeDoc.id)}
                      rel="noopener noreferrer"
                      target="_blank"
                    >
                      <ExternalLink size={14} /> Open tab
                    </a>
                    <a
                      className="secondary-button compact-button"
                      href={getDocumentDownloadUrl(activeDoc.id)}
                      rel="noopener noreferrer"
                      target="_blank"
                    >
                      <Download size={14} /> Download
                    </a>
                  </div>
                </div>

                <div className="agency-doc-meta-strip">
                  <div className="info-item">
                    <span>Original File</span>
                    <strong>{activeDoc.original_filename || '—'}</strong>
                  </div>
                  {activeDoc.identity_type && (
                    <div className="info-item">
                      <span>Identity Type</span>
                      <strong>{activeDoc.identity_type}</strong>
                    </div>
                  )}
                  {(activeDoc.education_level || activeDoc.education_qualification) && (
                    <div className="info-item">
                      <span>Qualification</span>
                      <strong>
                        <GraduationCap size={13} style={{ verticalAlign: 'middle', marginRight: '4px' }} />
                        {[activeDoc.education_level, activeDoc.education_qualification]
                          .filter(Boolean)
                          .join(' · ')}
                      </strong>
                    </div>
                  )}
                  <div className="info-item">
                    <span>Application</span>
                    <strong>
                      {activeDoc.application ? (
                        <Link className="subtle-link" to={`/applications/${activeDoc.application}`}>
                          {activeDoc.application_number || `#${activeDoc.application}`}
                        </Link>
                      ) : (
                        'Profile repository (unattached)'
                      )}
                    </strong>
                  </div>
                  {(activeDoc.verified_by_agency_name || activeDoc.verified_by_name) && (
                    <div className="info-item">
                      <span>Last Reviewed By</span>
                      <strong>
                        {activeDoc.verified_by_agency_name || activeDoc.verified_by_name}
                        {activeDoc.verified_by_agency_name && activeDoc.verified_by_name
                          ? ` (${activeDoc.verified_by_name})`
                          : ''}
                      </strong>
                    </div>
                  )}
                </div>

                {activeDoc.review_comments && (
                  <div
                    className={`justification-callout${
                      activeDoc.verification_status === 'REJECTED' ? ' rejected' : ''
                    }`}
                  >
                    <strong>Review Note</strong>
                    <p>{activeDoc.review_comments}</p>
                  </div>
                )}

                <div className="agency-doc-preview-box">
                  {isPreviewLoading ? (
                    <LoadingState label="Loading document preview…" />
                  ) : previewState.error ? (
                    <div className="doc-preview-fallback">
                      <FileText size={32} />
                      <p>{previewState.error}</p>
                      <a
                        className="primary-button compact-button"
                        href={getDocumentDownloadUrl(activeDoc.id)}
                        rel="noopener noreferrer"
                        target="_blank"
                      >
                        <Download size={14} /> Download file
                      </a>
                    </div>
                  ) : activeIsImage ? (
                    <img
                      alt={activeDoc.document_name}
                      className="agency-doc-preview-image"
                      src={previewState.blobUrl}
                    />
                  ) : activeIsPdf ? (
                    <iframe
                      className="agency-doc-preview-frame"
                      src={previewState.blobUrl}
                      title={`Inline preview of ${activeDoc.document_name}`}
                    />
                  ) : (
                    <div className="doc-preview-fallback">
                      <FileText size={32} />
                      <p>Inline preview is not supported for this file format.</p>
                      <a
                        className="primary-button compact-button"
                        href={getDocumentDownloadUrl(activeDoc.id)}
                        rel="noopener noreferrer"
                        target="_blank"
                      >
                        <Download size={14} /> Download file
                      </a>
                    </div>
                  )}
                </div>

                <div className="agency-doc-decision-bar">
                  {activeIsLocked ? (
                    <div className="muted-copy" style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <Lock size={15} />
                      <span>
                        This document is locked while attached to a{' '}
                        <strong>{activeDoc.application_status.replaceAll('_', ' ')}</strong> application.
                      </span>
                    </div>
                  ) : (
                    <>
                      <div className="agency-doc-decision-actions">
                        {activeDoc.verification_status !== 'VERIFIED' && (
                          <button
                            type="button"
                            className="primary-button"
                            disabled={busyId === `verify-${activeDoc.id}`}
                            onClick={() => handleVerifyActive(activeDoc.id)}
                          >
                            <CheckCircle2 size={16} />
                            {busyId === `verify-${activeDoc.id}` ? 'Verifying…' : 'Approve & Verify'}
                          </button>
                        )}
                        {activeDoc.verification_status !== 'REJECTED' && (
                          <button
                            type="button"
                            className="secondary-button agency-reject-trigger"
                            disabled={busyId === `verify-${activeDoc.id}`}
                            onClick={() => {
                              setRejectingDocId((curr) =>
                                curr === activeDoc.id ? null : activeDoc.id,
                              )
                              setRejectComment('')
                              onClearError?.()
                            }}
                          >
                            <XCircle size={16} /> Reject Document
                          </button>
                        )}
                        {nextPendingDoc && (
                          <button
                            type="button"
                            className="secondary-button"
                            onClick={() => {
                              setSelectedDocId(nextPendingDoc.id)
                              setRejectingDocId(null)
                            }}
                          >
                            Skip to Next Pending <ArrowRight size={15} />
                          </button>
                        )}
                      </div>

                      {rejectingDocId === activeDoc.id && (
                        <form
                          className="agency-reject-form"
                          onSubmit={(e) => handleRejectActive(e, activeDoc.id)}
                        >
                          <div className="agency-reject-chips">
                            <span style={{ fontSize: '12px', color: '#475569', fontWeight: 600 }}>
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
                              aria-label={`Rejection reason for ${activeDoc.document_name}`}
                              required
                              minLength={5}
                              placeholder="Enter clear reason for the student (min 5 characters)…"
                              value={rejectComment}
                              onChange={(e) => setRejectComment(e.target.value)}
                              style={{ flex: '1 1 260px' }}
                            />
                            <button
                              type="submit"
                              className="primary-button agency-confirm-reject-btn"
                              disabled={busyId === `verify-${activeDoc.id}`}
                            >
                              {busyId === `verify-${activeDoc.id}` ? 'Saving…' : 'Confirm Reject'}
                            </button>
                            <button
                              type="button"
                              className="secondary-button"
                              onClick={() => {
                                setRejectingDocId(null)
                                setRejectComment('')
                              }}
                            >
                              Cancel
                            </button>
                          </div>
                        </form>
                      )}
                    </>
                  )}
                </div>
              </>
            )}
          </section>
        </div>
      )}
    </div>
  )
}
