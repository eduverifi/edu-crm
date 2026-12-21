import { apiRequest, normalizeList } from './api'

export async function getDocuments(filters = {}) {
  const params = new URLSearchParams()
  if (filters.student) params.set('student', filters.student)
  if (filters.application) params.set('application', filters.application)
  const query = params.toString() ? `?${params.toString()}` : ''
  return normalizeList(await apiRequest(`documents/${query}`))
}

export function uploadDocument(formData) {
  return apiRequest('documents/', {
    method: 'POST',
    body: formData,
  })
}

export function uploadDocumentWithDetails(formData) {
  return apiRequest('documents/upload-with-details/', {
    method: 'POST',
    body: formData,
  })
}

export function replaceDocumentFile(id, file) {
  const formData = new FormData()
  formData.append('document_file', file)
  return apiRequest(`documents/${encodeURIComponent(id)}/`, {
    method: 'PATCH',
    body: formData,
  })
}

export function deleteDocument(id) {
  return apiRequest(`documents/${encodeURIComponent(id)}/`, {
    method: 'DELETE',
  })
}

export function attachDocumentToApplication(id, applicationOrOptions) {
  const body =
    applicationOrOptions && typeof applicationOrOptions === 'object'
      ? applicationOrOptions
      : { application: applicationOrOptions || null }
  return apiRequest(`documents/${encodeURIComponent(id)}/attach/`, {
    method: 'POST',
    body,
  })
}

export function verifyDocument(id, data) {
  return apiRequest(`documents/${encodeURIComponent(id)}/verification/`, {
    method: 'PATCH',
    body: data,
  })
}

export function getDocumentDownloadUrl(id) {
  const base = import.meta.env.VITE_API_BASE_URL || '/api/'
  const normalized = base.endsWith('/') ? base : `${base}/`
  return `${normalized}documents/${encodeURIComponent(id)}/download/`
}

export function getDocumentPreviewUrl(id) {
  return `${getDocumentDownloadUrl(id)}?inline=1`
}

export async function fetchDocumentPreviewBlob(id) {
  const response = await fetch(getDocumentPreviewUrl(id), {
    credentials: 'include',
  })
  if (!response.ok) {
    let message = 'Unable to preview this document.'
    try {
      const payload = await response.json()
      if (payload?.detail) message = payload.detail
    } catch {
      // Ignore non-JSON error responses
    }
    throw new Error(message)
  }
  const blob = await response.blob()
  const contentType = response.headers.get('Content-Type') || blob.type || ''
  return {
    blobUrl: URL.createObjectURL(blob),
    contentType,
  }
}
