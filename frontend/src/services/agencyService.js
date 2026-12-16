import { apiRequest, normalizeList } from './api'

export function getAgencyMe() {
  return apiRequest('agencies/me/')
}

export async function getAgencyMembers() {
  return normalizeList(await apiRequest('agencies/members/'))
}

export function createAgencyMember(payload) {
  return apiRequest('agencies/members/', {
    method: 'POST',
    body: payload,
  })
}

export function setAgencyMemberActive(id, isActive, reason = '') {
  return apiRequest(`agencies/members/${encodeURIComponent(id)}/`, {
    method: 'PATCH',
    body: {
      is_active: isActive,
      reason,
    },
  })
}

export const agencyService = {
  getAgencyMe,
  getAgencyMembers,
  createAgencyMember,
  setAgencyMemberActive,
}
