const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || '/api/'

export class ApiError extends Error {
  constructor(message, status, payload) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.payload = payload
  }
}

async function csrfToken(base) {
  const cookie = document.cookie
    .split('; ')
    .find((item) => item.startsWith('csrftoken='))

  if (cookie) return decodeURIComponent(cookie.slice('csrftoken='.length))

  const response = await fetch(`${base}csrf/`, {
    headers: { Accept: 'application/json' },
    credentials: 'include',
  })
  const contentType = response.headers.get('content-type') || ''
  const payload = contentType.includes('application/json')
    ? await response.json()
    : await response.text()

  if (!response.ok) {
    throw new ApiError(responseMessage(payload, response.status), response.status, payload)
  }
  if (typeof payload?.csrfToken !== 'string' || !payload.csrfToken) {
    throw new ApiError('The CSRF endpoint returned no token.', response.status, payload)
  }

  return payload.csrfToken
}

function responseMessage(payload, status) {
  if (typeof payload === 'string') return payload
  if (payload?.detail) return payload.detail
  if (payload && typeof payload === 'object') {
    return Object.entries(payload)
      .map(([field, messages]) => {
        const detail = Array.isArray(messages)
          ? messages
              .map((message) =>
                typeof message === 'string' ? message : message?.message,
              )
              .filter(Boolean)
              .join(' ')
          : messages
        return `${field}: ${detail}`
      })
      .join(' ')
  }
  return `Request failed (${status}).`
}

export async function apiRequest(path, options = {}) {
  const method = options.method || 'GET'
  const base = API_BASE_URL.endsWith('/') ? API_BASE_URL : `${API_BASE_URL}/`
  const headers = new Headers(options.headers || {})
  headers.set('Accept', 'application/json')

  const isFormData = options.body instanceof FormData
  if (options.body !== undefined && !isFormData) {
    headers.set('Content-Type', 'application/json')
  }

  if (!['GET', 'HEAD', 'OPTIONS', 'TRACE'].includes(method.toUpperCase())) {
    headers.set('X-CSRFToken', await csrfToken(base))
  }

  const endpoint = path.replace(/^\/+/, '')
  const response = await fetch(`${base}${endpoint}`, {
    ...options,
    method,
    headers,
    credentials: 'include',
    body:
      options.body === undefined || isFormData
        ? options.body
        : JSON.stringify(options.body),
  })

  const contentType = response.headers.get('content-type') || ''
  const payload = contentType.includes('application/json')
    ? await response.json()
    : await response.text()

  if (!response.ok) {
    throw new ApiError(responseMessage(payload, response.status), response.status, payload)
  }

  return payload
}

export function normalizeList(payload) {
  if (Array.isArray(payload)) return payload
  if (Array.isArray(payload?.results)) return payload.results
  throw new TypeError('Expected a list response from the EduConnect API.')
}
