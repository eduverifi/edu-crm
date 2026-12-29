import { Download } from 'lucide-react'

import { useAuth } from '../context/useAuth'

export default function ImportFromApiButton({
  compact = false,
  className = '',
  loading = false,
  onClick,
}) {
  const { role } = useAuth()

  if (role !== 'AGENT' && role !== 'UNIVERSITY') {
    return null
  }

  const buttonClasses = [
    'import-from-btn',
    compact ? 'compact-button' : '',
    className,
  ]
    .filter(Boolean)
    .join(' ')

  return (
    <button
      type="button"
      className={buttonClasses}
      disabled={loading}
      onClick={onClick}
      title="Import student details and documents from external API"
    >
      <Download size={compact ? 14 : 15} />
      <span>{loading ? 'Importing…' : 'Import from'}</span>
    </button>
  )
}
