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

export function attachDocumentToApplication(id, applicationId) {
  return apiRequest(`documents/${encodeURIComponent(id)}/attach/`, {
    method: 'POST',
    body: { application: applicationId || null },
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
