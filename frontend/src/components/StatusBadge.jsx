const labels = {
  draft: 'Draft',
  ready: 'Ready for submission',
  submitted: 'Submitted',
  under_review: 'Under review',
  accepted: 'Accepted',
  rejected: 'Rejected',
  more_info: 'More information',
}

export default function StatusBadge({ status }) {
  const value = status || 'unknown'
  return (
    <span className={`status-badge status-${value}`}>
      {labels[value] || value.replaceAll('_', ' ')}
    </span>
  )
}
