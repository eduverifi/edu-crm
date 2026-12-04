import { AlertCircle, LoaderCircle } from 'lucide-react'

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

export function EmptyState({ title, description, action }) {
  return (
    <div className="empty-state">
      <div className="empty-state-mark">E</div>
      <h3>{title}</h3>
      <p>{description}</p>
      {action}
    </div>
  )
}
