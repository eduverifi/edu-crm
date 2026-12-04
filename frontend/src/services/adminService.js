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

export function setUniversityStatus(id, status) {
  return apiRequest(`admin/universities/${encodeURIComponent(id)}/set-status/`, {
    method: 'POST',
    body: { status },
  })
}

export function resetUniversityPassword(id, newPassword) {
  return apiRequest(`admin/universities/${encodeURIComponent(id)}/reset-password/`, {
    method: 'POST',
    body: { new_password: newPassword },
  })
}

export async function getAdminAgents() {
  return normalizeList(await apiRequest('admin/agents/'))
}

export function createAdminAgent(data) {
  return apiRequest('admin/agents/', {
    method: 'POST',
    body: data,
  })
}

export function setAgentActive(id, isActive) {
  return apiRequest(`admin/agents/${encodeURIComponent(id)}/`, {
    method: 'PATCH',
    body: { is_active: isActive },
  })
}