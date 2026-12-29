import { apiRequest } from './api'

export async function identifyCurrentRole() {
  const session = await apiRequest('auth/session/')
  if (!session.authenticated) {
    return { role: null, profile: null, user: null }
  }

  const user = session.user
  if (user.role === 'STUDENT') {
    let profile = null
    try {
      profile = await apiRequest('students/my-profile/')
    } catch (error) {
      if (error.status !== 404) throw error
    }
    return { role: 'STUDENT', profile, user }
  }

  if (['AGENT', 'ADMIN', 'UNIVERSITY'].includes(user.role)) {
    return { role: user.role, profile: null, user }
  }

  return { role: 'UNSUPPORTED', profile: null, user }
}

export function signIn(credentials) {
  return apiRequest('auth/login/', { method: 'POST', body: credentials })
}

export function signUp(details) {
  return apiRequest('auth/signup/', { method: 'POST', body: details })
}

export function signOut() {
  return apiRequest('auth/logout/', { method: 'POST' })
}
