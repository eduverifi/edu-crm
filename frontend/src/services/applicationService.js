import { apiRequest, normalizeList } from './api'

export async function getApplications() {
  return normalizeList(await apiRequest('applications/'))
}

export function getApplication(id) {
  return apiRequest(`applications/${encodeURIComponent(id)}/`)
}

export function createApplication(data) {
  return apiRequest('applications/', { method: 'POST', body: data })
}

export function updateApplication(id, data) {
  return apiRequest(`applications/${encodeURIComponent(id)}/`, {
    method: 'PATCH',
    body: data,
  })
}

export async function getApplicationHistory(id) {
  return normalizeList(
    await apiRequest(`applications/${encodeURIComponent(id)}/history/`),
  )
}

export function updateApplicationStatus(id, data) {
  return apiRequest(`applications/${encodeURIComponent(id)}/status/`, {
    method: 'PATCH',
    body: data,
  })
}

export async function getCatalogUniversities() {
  return normalizeList(await apiRequest('applications/catalog/universities/'))
}

export async function getCatalogCourses(universityId) {
  const query = universityId ? `?university=${encodeURIComponent(universityId)}` : ''
  return normalizeList(await apiRequest(`applications/catalog/courses/${query}`))
}
