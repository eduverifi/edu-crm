import { useEffect } from 'react'

let currentAlert = null
const listeners = new Set()

function notify() {
  for (const listener of listeners) {
    listener(currentAlert)
  }
}

export function publishError(message, options = {}) {
  const text = String(message || '').trim()
  if (!text) return
  currentAlert = {
    id: Date.now() + Math.random(),
    type: 'error',
    title: options.title || 'Unable to complete request',
    message: text,
    actionLabel: options.actionLabel || '',
    actionTo: options.actionTo || '',
  }
  notify()
}

export function clearGlobalError() {
  if (!currentAlert) return
  currentAlert = null
  notify()
}

export function subscribeAlerts(listener) {
  listeners.add(listener)
  listener(currentAlert)
  return () => {
    listeners.delete(listener)
  }
}

export function useSyncedError(message, options = {}) {
  const { title = '', actionLabel = '', actionTo = '' } = options
  useEffect(() => {
    if (message) {
      publishError(message, { title, actionLabel, actionTo })
    } else {
      clearGlobalError()
    }
  }, [message, title, actionLabel, actionTo])

  useEffect(() => () => clearGlobalError(), [])
}
