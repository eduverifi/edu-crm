import { apiRequest, normalizeList } from './api'

export function getUniversityProfile() {
  return apiRequest('universities/profile/')
}

export function updateUniversityProfile(data) {
  return apiRequest('universities/profile/', {
    method: 'PATCH',
    body: data,
  })
}

export async function getDepartments() {
  return normalizeList(await apiRequest('departments/'))
}

export function createDepartment(data) {
  return apiRequest('departments/', {
    method: 'POST',
    body: data,
  })
}

export function updateDepartment(id, data) {
  return apiRequest(`departments/${encodeURIComponent(id)}/`, {
    method: 'PATCH',
    body: data,
  })
}

export function setDepartmentStatus(id, status) {
  return apiRequest(`departments/${encodeURIComponent(id)}/status/`, {
    method: 'PATCH',
    body: { status },
  })
}

export async function getCourses() {
  return normalizeList(await apiRequest('courses/'))
}

export function createCourse(data) {
  return apiRequest('courses/', {
    method: 'POST',
    body: data,
  })
}

export function updateCourse(courseId, data) {
  return apiRequest(`courses/${encodeURIComponent(courseId)}/`, {
    method: 'PATCH',
    body: data,
  })
}

export function toggleCourseStatus(courseId) {
  return apiRequest(`courses/${encodeURIComponent(courseId)}/toggle-status/`, {
    method: 'PATCH',
  })
}
