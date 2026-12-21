import { apiRequest, normalizeList } from './api'

const relatedEndpoints = {
  identity_documents: 'identities/',
  english_tests: 'english-tests/',
  education_records: 'education/',
  work_experiences: 'work-experience/',
}

export async function getStudents() {
  return normalizeList(await apiRequest('students/'))
}

export function getStudent(id) {
  return apiRequest(`students/${encodeURIComponent(id)}/`)
}

export function getMyProfile() {
  return apiRequest('students/my-profile/')
}

export function createStudent(data) {
  return apiRequest('students/', { method: 'POST', body: data })
}

export function updateStudent(id, data) {
  return apiRequest(`students/${encodeURIComponent(id)}/`, {
    method: 'PUT',
    body: data,
  })
}

export function patchStudent(id, data) {
  return apiRequest(`students/${encodeURIComponent(id)}/`, {
    method: 'PATCH',
    body: data,
  })
}

export async function getRelatedStudentRecords(id) {
  const records = await Promise.all(
    Object.entries(relatedEndpoints).map(async ([key, endpoint]) => [
      key,
      normalizeList(await apiRequest(endpoint)).filter(
        (record) => String(record.student) === String(id),
      ),
    ]),
  )

  return Object.fromEntries(records)
}

export function createRelatedStudentRecord(collection, studentId, data) {
  const endpoint = relatedEndpoints[collection]
  if (!endpoint) throw new TypeError(`Unknown student record collection: ${collection}`)
  return apiRequest(endpoint, {
    method: 'POST',
    body: { ...data, student: studentId },
  })
}

export function updateRelatedStudentRecord(collection, id, data) {
  const endpoint = relatedEndpoints[collection]
  if (!endpoint) throw new TypeError(`Unknown student record collection: ${collection}`)
  return apiRequest(`${endpoint}${encodeURIComponent(id)}/`, {
    method: 'PATCH',
    body: data,
  })
}

export function deleteRelatedStudentRecord(collection, id) {
  const endpoint = relatedEndpoints[collection]
  if (!endpoint) throw new TypeError(`Unknown student record collection: ${collection}`)
  return apiRequest(`${endpoint}${encodeURIComponent(id)}/`, { method: 'DELETE' })
}

export async function getAvailableAgencies() {
  return normalizeList(await apiRequest('students/available-agencies/'))
}

export async function getAgencyLinks() {
  return normalizeList(await apiRequest('agency-links/'))
}

export function linkAgency(agencyId, allowSubmitOnBehalf = false) {
  return apiRequest('agency-links/', {
    method: 'POST',
    body: {
      agency: Number(agencyId),
      allow_submit_on_behalf: Boolean(allowSubmitOnBehalf),
    },
  })
}

export function updateAgencyLinkConsent(linkId, allowSubmitOnBehalf) {
  return apiRequest(`agency-links/${encodeURIComponent(linkId)}/`, {
    method: 'PATCH',
    body: { allow_submit_on_behalf: Boolean(allowSubmitOnBehalf) },
  })
}

export function unlinkAgency(linkId) {
  return apiRequest(`agency-links/${encodeURIComponent(linkId)}/`, {
    method: 'DELETE',
  })
}

export function respondToAgencyLink(linkId, action, allowSubmitOnBehalf) {
  const body = { action }
  if (allowSubmitOnBehalf !== undefined) {
    body.allow_submit_on_behalf = Boolean(allowSubmitOnBehalf)
  }
  return apiRequest(`agency-links/${encodeURIComponent(linkId)}/respond/`, {
    method: 'POST',
    body,
  })
}

export function connectAgencyByCode(inviteCode) {
  return apiRequest('agency-links/connect-by-code/', {
    method: 'POST',
    body: { invite_code: inviteCode },
  })
}

export function onboardOrLinkStudent(data) {
  return apiRequest('students/onboard-or-link/', {
    method: 'POST',
    body: data,
  })
}
