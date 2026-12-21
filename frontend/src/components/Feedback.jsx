import { AlertCircle, CheckCircle2, FolderOpen, LoaderCircle } from 'lucide-react'

export function LoadingState({ label = 'Loading data…' }) {
  return (
    <div className="feedback-card" role="status">
      <LoaderCircle className="spin" size={20} />
      <span>{label}</span>
    </div>
  )
}

export function ErrorState({ message, onRetry }) {
  return (
    <div className="feedback-card feedback-error" role="alert">
      <AlertCircle size={20} />
      <div>
        <strong>Could not load this information</strong>
        <p>{message}</p>
        {onRetry && (
          <button className="text-button" type="button" onClick={onRetry}>
            Try again
          </button>
        )}
      </div>
    </div>
  )
}

export function SuccessBanner({ message, onDismiss }) {
  if (!message) return null
  return (
    <div className="inline-success" role="status">
      <span style={{ display: 'inline-flex', alignItems: 'center', gap: '8px' }}>
        <CheckCircle2 size={17} />
        <span>{message}</span>
      </span>
      {onDismiss && (
        <button
          type="button"
          className="inline-dismiss"
          aria-label="Dismiss message"
          onClick={onDismiss}
        >
          ×
        </button>
      )}
    </div>
  )
}

export function EmptyState({ title, description, action, icon: Icon = FolderOpen }) {
  return (
    <div className="empty-state">
      <div className="empty-state-mark">
        <Icon size={20} />
      </div>
      <h3>{title}</h3>
      <p>{description}</p>
      {action}
    </div>
  )
}
