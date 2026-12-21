import { useEffect, useState } from 'react'
import { Download, ExternalLink, FileText, X } from 'lucide-react'

import { LoadingState } from './Feedback'
import StatusBadge from './StatusBadge'
import {
  fetchDocumentPreviewBlob,
  getDocumentDownloadUrl,
  getDocumentPreviewUrl,
} from '../services/documentService'

function getExtension(filename) {
  if (!filename) return ''
  const parts = String(filename).split('.')
  return parts.length > 1 ? parts.pop().toLowerCase() : ''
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

export default function DocumentPreviewModal({ doc, categoryName, onClose }) {
  const [blobUrl, setBlobUrl] = useState('')
  const [contentType, setContentType] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    if (!doc) return undefined
    let active = true
    let createdUrl = ''
    setLoading(true)
    setError('')
    setBlobUrl('')

    fetchDocumentPreviewBlob(doc.id)
      .then(({ blobUrl: nextUrl, contentType: nextType }) => {
        if (!active) {
          URL.revokeObjectURL(nextUrl)
          return
        }
        createdUrl = nextUrl
        setBlobUrl(nextUrl)
        setContentType(nextType)
      })
      .catch((previewError) => {
        if (active) setError(previewError.message || 'Could not load document preview.')
      })
      .finally(() => {
        if (active) setLoading(false)
      })

    return () => {
      active = false
      if (createdUrl) URL.revokeObjectURL(createdUrl)
    }
  }, [doc])

  if (!doc) return null

  const ext = getExtension(doc.original_filename || doc.document_name)
  const normalizedType = String(contentType).toLowerCase()
  const isImage =
    normalizedType.startsWith('image/') ||
    ['jpg', 'jpeg', 'png', 'gif', 'webp'].includes(ext)
  const isPdf = normalizedType.includes('pdf') || ext === 'pdf'
  const uploadDate = formatUploadDate(doc.uploaded_at || doc.created_at)

  return (
    <div
      className="doc-preview-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="doc-preview-title"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <div className="doc-preview-modal panel">
        <header className="doc-preview-header">
          <div>
            <p className="eyebrow">{categoryName || doc.document_category}</p>
            <h2 id="doc-preview-title">{doc.document_name}</h2>
            <div className="doc-preview-meta">
              <span>{doc.original_filename || 'Uploaded file'}</span>
              <span>· Uploaded {uploadDate}</span>
              <StatusBadge status={doc.verification_status?.toLowerCase()} />
            </div>
          </div>
          <div className="doc-preview-actions">
            <a
              className="secondary-button compact-button"
              href={getDocumentPreviewUrl(doc.id)}
              rel="noopener noreferrer"
              target="_blank"
            >
              <ExternalLink size={14} /> Open tab
            </a>
            <a
              className="primary-button compact-button"
              href={getDocumentDownloadUrl(doc.id)}
              rel="noopener noreferrer"
              target="_blank"
            >
              <Download size={14} /> Download
            </a>
            <button
              aria-label="Close document preview"
              className="secondary-button compact-button"
              onClick={onClose}
              type="button"
            >
              <X size={16} /> Close
            </button>
          </div>
        </header>

        <div className="doc-preview-body">
          {loading ? (
            <LoadingState label="Loading document preview…" />
          ) : error ? (
            <div className="doc-preview-fallback">
              <FileText size={32} />
              <p>{error}</p>
              <a
                className="primary-button compact-button"
                href={getDocumentDownloadUrl(doc.id)}
                rel="noopener noreferrer"
                target="_blank"
              >
                <Download size={14} /> Download instead
              </a>
            </div>
          ) : isImage ? (
            <img
              alt={doc.document_name}
              className="doc-preview-image"
              src={blobUrl}
            />
          ) : isPdf ? (
            <object
              aria-label={`Preview of ${doc.document_name}`}
              className="doc-preview-frame"
              data={blobUrl}
              type="application/pdf"
            >
              <div className="doc-preview-fallback">
                <FileText size={32} />
                <p>Inline PDF preview is not available in this browser view.</p>
                <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', justifyContent: 'center' }}>
                  <a
                    className="secondary-button compact-button"
                    href={getDocumentPreviewUrl(doc.id)}
                    rel="noopener noreferrer"
                    target="_blank"
                  >
                    <ExternalLink size={14} /> Open in new tab
                  </a>
                  <a
                    className="primary-button compact-button"
                    href={getDocumentDownloadUrl(doc.id)}
                    rel="noopener noreferrer"
                    target="_blank"
                  >
                    <Download size={14} /> Download PDF
                  </a>
                </div>
              </div>
            </object>
          ) : (
            <div className="doc-preview-fallback">
              <FileText size={32} />
              <p>Inline preview is not supported for this file format.</p>
              <a
                className="primary-button compact-button"
                href={getDocumentDownloadUrl(doc.id)}
                rel="noopener noreferrer"
                target="_blank"
              >
                <Download size={14} /> Download file
              </a>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
