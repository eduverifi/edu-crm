import { apiRequest, normalizeList } from './api'

export async function getApplications() {
  return normalizeList(await apiRequest('applications/'))
}

export function getApplication(id) {
  return apiRequest(`applications/${encodeURIComponent(id)}/`)
}

export function getApplicationStudentDossier(id) {
  return apiRequest(`applications/${encodeURIComponent(id)}/student-dossier/`)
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

export function deleteApplication(id) {
  return apiRequest(`applications/${encodeURIComponent(id)}/`, {
    method: 'DELETE',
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

export function confirmSubmitApplication(id, remarks = '') {
  return apiRequest(`applications/${encodeURIComponent(id)}/confirm-submit/`, {
    method: 'POST',
    body: { remarks },
  })
}

export async function getApplicationFormOptions(filters = {}) {
  const params = new URLSearchParams()
  if (filters.student) params.set('student', String(filters.student))
  if (filters.education_level) params.set('education_level', String(filters.education_level))
  const query = params.toString() ? `?${params.toString()}` : ''
  return apiRequest(`applications/form-options/${query}`)
}

export async function getCatalogUniversities() {
  return normalizeList(await apiRequest('applications/catalog/universities/'))
}

export async function getCatalogCourses(universityOrFilters = {}) {
  const params = new URLSearchParams()
  if (typeof universityOrFilters === 'string' || typeof universityOrFilters === 'number') {
    if (universityOrFilters) params.set('university', String(universityOrFilters))
  } else if (universityOrFilters && typeof universityOrFilters === 'object') {
    if (universityOrFilters.university) params.set('university', String(universityOrFilters.university))
    if (universityOrFilters.country) params.set('country', universityOrFilters.country)
    if (universityOrFilters.state) params.set('state', universityOrFilters.state)
    if (universityOrFilters.qualification_level) {
      params.set('qualification_level', universityOrFilters.qualification_level)
    }
    if (universityOrFilters.intake) params.set('intake', universityOrFilters.intake)
  }
  const query = params.toString() ? `?${params.toString()}` : ''
  return normalizeList(await apiRequest(`applications/catalog/courses/${query}`))
}


export function importApplicationFromApi(id, data) {
  return apiRequest(`applications/${encodeURIComponent(id)}/import-from-api/`, {
    method: 'POST',
    body: data,
  })
}
