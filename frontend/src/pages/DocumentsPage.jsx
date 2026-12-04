import { useCallback, useEffect, useState } from 'react'
import { FileCheck2, ShieldCheck } from 'lucide-react'

import { EmptyState, ErrorState, LoadingState } from '../components/Feedback'
import StatusBadge from '../components/StatusBadge'
import { apiRequest, normalizeList } from '../services/api'

export default function DocumentsPage() {
  const [records, setRecords] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const load = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      setRecords(normalizeList(await apiRequest('identities/')))
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    load()
  }, [load])

  if (loading) return <LoadingState label="Loading identity records…" />
  if (error) return <ErrorState message={error} onRetry={load} />

  return (
    <div className="page-stack">
      <section className="page-heading">
        <div>
          <p className="eyebrow">DOCUMENTS</p>
          <h1>Identity records</h1>
          <p className="muted-copy">The available endpoint stores identity metadata and verification status.</p>
        </div>
      </section>
      <section className="panel list-panel">
        {records.length ? (
          <div className="table-scroll">
            <table className="data-table">
              <thead><tr><th>Document</th><th>Student ID</th><th>Issuing country</th><th>Expiry</th><th>Verification</th></tr></thead>
              <tbody>
                {records.map((record) => (
                  <tr key={record.id}>
                    <td><span className="application-cell"><span className="record-avatar record-avatar-blue"><FileCheck2 size={17} /></span><span><strong>{record.document_type}</strong><small>{record.document_number}</small></span></span></td>
                    <td>{record.student}</td>
                    <td>{record.issuing_country || '—'}</td>
                    <td>{record.document_expiry_date || '—'}</td>
                    <td><StatusBadge status={record.verification_status?.toLowerCase()} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <EmptyState title="No identity records" description="No identity metadata is available to this account." />
        )}
      </section>
      <div className="notice-card">
        <ShieldCheck size={19} />
        <p>File upload, preview, download and application-document endpoints are not implemented in the backend yet. This page does not pretend identity metadata is a stored file.</p>
      </div>
    </div>
  )
}
