import { useEffect, useState } from 'react'
import { AlertCircle, ArrowUpRight, X } from 'lucide-react'
import { Link, useLocation } from 'react-router-dom'

import { clearGlobalError, subscribeAlerts } from '../utils/alertBus'

export default function GlobalAlertBar({ variant = 'workspace' }) {
  const [alert, setAlert] = useState(null)
  const location = useLocation()

  useEffect(() => subscribeAlerts(setAlert), [])

  useEffect(() => {
    clearGlobalError()
  }, [location.pathname])

  if (!alert) return null

  return (
    <div
      className={`global-alert-dock${variant === 'admin' ? ' is-admin' : ''}`}
      role="alert"
      aria-live="assertive"
    >
      <div className="global-alert-card">
        <div className="global-alert-icon" aria-hidden="true">
          <AlertCircle size={18} />
        </div>
        <div className="global-alert-copy">
          <strong>{alert.title}</strong>
          <p>{alert.message}</p>
        </div>
        <div className="global-alert-actions">
          {alert.actionTo && alert.actionLabel && (
            <Link
              className="secondary-button compact-button"
              to={alert.actionTo}
              onClick={clearGlobalError}
            >
              {alert.actionLabel} <ArrowUpRight size={14} />
            </Link>
          )}
          <button
            type="button"
            className="global-alert-close"
            aria-label="Dismiss error notification"
            onClick={clearGlobalError}
          >
            <X size={16} />
          </button>
        </div>
      </div>
    </div>
  )
}
