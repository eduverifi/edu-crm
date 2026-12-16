import { apiRequest, normalizeList } from './api'

export function getAdminSummary() {
  return apiRequest('admin/summary/')
}

export async function getAdminUniversities() {
  return normalizeList(await apiRequest('admin/universities/'))
}

export function createAdminUniversity(data) {
  return apiRequest('admin/universities/', {
    method: 'POST',
    body: data,
  })
}

export function setUniversityStatus(id, status, reason = '') {
  return apiRequest(`admin/universities/${encodeURIComponent(id)}/set-status/`, {
    method: 'POST',
    body: { status, reason },
  })
}

export function resetUniversityPassword(id, newPassword) {
  return apiRequest(`admin/universities/${encodeURIComponent(id)}/reset-password/`, {
    method: 'POST',
    body: { new_password: newPassword },
  })
}

export async function getAdminAgencies() {
  return normalizeList(await apiRequest('admin/agencies/'))
}

export function createAdminAgency(data) {
  return apiRequest('admin/agencies/', {
    method: 'POST',
    body: data,
  })
}

export function setAgencyActive(id, isActive, reason = '') {
  return apiRequest(`admin/agencies/${encodeURIComponent(id)}/`, {
    method: 'PATCH',
    body: { is_active: isActive, reason },
  })
}

export const getAdminAgents = getAdminAgencies
export const createAdminAgent = createAdminAgency
export const setAgentActive = setAgencyActive
