const labels = {
  draft: 'Draft',
  ready: 'Ready for submission',
  submitted: 'Submitted',
  under_review: 'Under review',
  waitlisted: 'Waitlisted',
  accepted: 'Accepted',
  rejected: 'Rejected',
  more_info: 'More information',
  pending: 'Pending',
  verified: 'Verified',
  approved: 'Approved',
  revoked: 'Revoked',
  active: 'Active',
  inactive: 'Inactive',
  suspended: 'Suspended',
}

export default function StatusBadge({ status }) {
  const value = String(status || 'unknown').toLowerCase()
  return (
    <span className={`status-badge status-${value}`}>
      <span className="status-dot" aria-hidden="true" />
      {labels[value] || value.replaceAll('_', ' ')}
    </span>
  )
}
