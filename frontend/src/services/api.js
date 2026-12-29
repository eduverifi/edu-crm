
import axios from 'axios'

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || '/api/'

export class ApiError extends Error {
  constructor(message, status, payload) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.payload = payload
  }
}

// Get the CSRF token from Django
async function csrfToken(base) {
  try {
    const response = await axios.get(`${base}csrf/`, {
      params: { _: Date.now() },
      headers: {
        Accept: 'application/json',
        'Cache-Control': 'no-cache',
      },
      withCredentials: true,
    })

    if (
      typeof response.data?.csrfToken !== 'string' ||
      !response.data.csrfToken
    ) {
      const isHtml =
        typeof response.data === 'string' &&
        response.data.trim().startsWith('<')
      throw new ApiError(
        isHtml
          ? 'The CSRF endpoint returned HTML instead of JSON. Ensure /api/ requests are reaching the Django backend.'
          : 'The CSRF endpoint returned no token.',
        response.status,
        response.data,
      )
    }

    return response.data.csrfToken
  } catch (error) {
    if (error instanceof ApiError) throw error

    const payload = error.response?.data
    const status = error.response?.status

    if (status) {
      throw new ApiError(responseMessage(payload, status), status, payload)
    }

    throw error
  }
}

function formatFieldName(field) {
  if (!field || field === 'non_field_errors' || field === 'detail') return ''
  return field
    .replaceAll('_', ' ')
    .replace(/\b\w/g, (ch) => ch.toUpperCase())
}

function extractMessageText(value) {
  if (typeof value === 'string') return value.trim()
  if (Array.isArray(value)) {
    return value.map(extractMessageText).filter(Boolean).join(' ')
  }
  if (value && typeof value === 'object') {
    if (value.message) return String(value.message).trim()
    return Object.entries(value)
      .map(([k, v]) => {
        const label = formatFieldName(k)
        const text = extractMessageText(v)
        if (!text) return ''
        return label ? `${label}: ${text}` : text
      })
      .filter(Boolean)
      .join(' ')
  }
  return value == null ? '' : String(value)
}

// Extract a readable error message from Django responses
function responseMessage(payload, status) {
  if (typeof payload === 'string') {
    if (payload.trim().startsWith('<')) {
      return status === 403
        ? 'Security check (CSRF) failed or access was denied. Refresh the page and try again.'
        : `Server returned an unexpected error (${status}).`
    }

    return payload
  }

  if (payload?.detail) {
    return extractMessageText(payload.detail)
  }

  if (payload && typeof payload === 'object') {
    const combined = Object.entries(payload)
      .map(([field, messages]) => {
        const detail = extractMessageText(messages)
        if (!detail) return ''
        const label = formatFieldName(field)
        return label ? `${label}: ${detail}` : detail
      })
      .filter(Boolean)
      .join(' ')
    if (combined) return combined
  }

  return `Request failed (${status}).`
}

// Common API request function
export async function apiRequest(path, options = {}) {
  const method = (options.method || 'GET').toUpperCase()

  const base = API_BASE_URL.endsWith('/')
    ? API_BASE_URL
    : `${API_BASE_URL}/`

  const headers = {
    Accept: 'application/json',
    'Cache-Control': 'no-cache',
    Pragma: 'no-cache',
    ...(options.headers || {}),
  }

  const isFormData =
    typeof FormData !== 'undefined' && options.body instanceof FormData

  if (options.body !== undefined && !isFormData) {
    headers['Content-Type'] = 'application/json'
  }

  // Add CSRF token for unsafe HTTP methods
  if (!['GET', 'HEAD', 'OPTIONS', 'TRACE'].includes(method)) {
    headers['X-CSRFToken'] = await csrfToken(base)
  }

  const endpoint = path.replace(/^\/+/, '')
  const params =
    method === 'GET'
      ? { ...(options.params || {}), _: Date.now() }
      : options.params

  try {
    const response = await axios.request({
      url: `${base}${endpoint}`,
      method,
      headers,
      params,
      withCredentials: true,
      data: options.body,
    })

    return response.data
  } catch (error) {
    if (axios.isAxiosError(error)) {
      const payload = error.response?.data
      const status = error.response?.status

      if (status) {
        throw new ApiError(responseMessage(payload, status), status, payload)
      }
      throw new ApiError(
        'Unable to reach the server. Please check your connection and try again.',
        0,
        null,
      )
    }

    throw error
  }
}

// Handle Django REST Framework list responses
export function normalizeList(payload) {
  if (Array.isArray(payload)) {
    return payload
  }

  if (Array.isArray(payload?.results)) {
    return payload.results
  }

  throw new TypeError(
    'Expected a list response from the EduConnect API.',
  )
}
