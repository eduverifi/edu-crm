import { apiRequest, normalizeList } from './api'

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
  const collections = [
    ['identity_documents', 'identities/'],
    ['english_tests', 'english-tests/'],
    ['education_records', 'education/'],
    ['work_experiences', 'work-experience/'],
  ]

  const records = await Promise.all(
    collections.map(async ([key, endpoint]) => [
      key,
      normalizeList(await apiRequest(endpoint)).filter(
        (record) => String(record.student) === String(id),
      ),
    ]),
  )

  return Object.fromEntries(records)
}
