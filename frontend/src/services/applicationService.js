
import { apiRequest, normalizeList } from './api'

export async function getApplications() {
  return normalizeList(await apiRequest('applications/'))
}

export function createApplication(data) {
  return apiRequest('applications/', { method: 'POST', body: data })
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
