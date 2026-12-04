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
