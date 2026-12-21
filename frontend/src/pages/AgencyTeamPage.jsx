import { useCallback, useEffect, useState } from 'react'
import { Copy, Eye, EyeOff } from 'lucide-react'
import StatusBadge from '../components/StatusBadge'
import { EmptyState, ErrorState, LoadingState, SuccessBanner } from '../components/Feedback'
import { agencyService } from '../services/agencyService'
import { useSyncedError } from '../utils/alertBus'

export default function AgencyTeamPage() {
  const [agencyInfo, setAgencyInfo] = useState(null)
  const [members, setMembers] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  useSyncedError(error, { title: 'Agency team error' })

  const [formState, setFormState] = useState({
    user_name: '',
    user_email: '',
    user_password: '',
  })
  const [creating, setCreating] = useState(false)

  const [deactivatingId, setDeactivatingId] = useState(null)
  const [deactivationReason, setDeactivationReason] = useState('')
  const [updatingId, setUpdatingId] = useState(null)
  const [showPassword, setShowPassword] = useState(false)
  const [copiedCode, setCopiedCode] = useState(false)

  const loadData = useCallback(async ({ silent = false } = {}) => {
    if (!silent) setLoading(true)
    setError('')
    try {
      const [meData, membersData] = await Promise.all([
        agencyService.getAgencyMe(),
        agencyService.getAgencyMembers(),
      ])
      setAgencyInfo(meData)
      setMembers(membersData)
    } catch (err) {
      setError(err?.message || 'Unable to load agency team details.')
    } finally {
      if (!silent) setLoading(false)
    }
  }, [])

  useEffect(() => {
    loadData()
  }, [loadData])

  async function handleCreateMember(event) {
    event.preventDefault()
    setError('')
    setNotice('')
    const cleanName = formState.user_name.trim()
    const cleanEmail = formState.user_email.trim()
    if (!cleanName) {
      setError('Full name is required.')
      return
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setError('Enter a valid work email address.')
      return
    }
    if (formState.user_password.length < 8) {
      setError('Initial password must be at least 8 characters.')
      return
    }
    setCreating(true)
    try {
      await agencyService.createAgencyMember({
        user_name: cleanName,
        user_email: cleanEmail,
        user_password: formState.user_password,
      })
      setFormState({ user_name: '', user_email: '', user_password: '' })
      setNotice('Agent account created and linked to your agency.')
      await loadData({ silent: true })
    } catch (err) {
      setError(err?.message || 'Failed to add agent account.')
    } finally {
      setCreating(false)
    }
  }

  async function handleToggleActive(member, nextActive, reason = '') {
    setError('')
    setNotice('')
    if (!nextActive && reason.trim().length < 5) {
      setError('Please enter a deactivation reason of at least 5 characters.')
      return
    }
    setUpdatingId(member.id)
    try {
      await agencyService.setAgencyMemberActive(member.id, nextActive, reason.trim())
      setDeactivatingId(null)
      setDeactivationReason('')
      setNotice(
        nextActive
          ? `${member.name || member.email} reactivated.`
          : `${member.name || member.email} deactivated. All student links remain with your agency.`,
      )
      await loadData({ silent: true })
    } catch (err) {
      setError(err?.message || 'Failed to update agent status.')
    } finally {
      setUpdatingId(null)
    }
  }

  if (loading) return <LoadingState label="Loading agency team…" />
  if (error && !agencyInfo) return <ErrorState message={error} onRetry={() => loadData()} />

  return (
    <div className="page-stack">
      <section className="page-heading">
        <div>
          <p className="eyebrow">AGENTS UNDER AGENCY</p>
          <h1>Agents — {agencyInfo?.agency?.name || 'Your Agency'}</h1>
          <p className="muted-copy">
            Add or deactivate agents under {agencyInfo?.agency?.name || 'your agency'}. Student links belong to the agency so deactivating an agent never orphans any student.
          </p>
        </div>
        {agencyInfo?.agency?.invite_code && (
          <button
            type="button"
            className="secondary-button"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(agencyInfo.agency.invite_code)
                setCopiedCode(true)
                setTimeout(() => setCopiedCode(false), 2000)
              } catch {
                setCopiedCode(false)
              }
            }}
          >
            <Copy size={15} /> Invite Code: <strong>{agencyInfo.agency.invite_code}</strong> ({copiedCode ? 'Copied!' : 'Copy'})
          </button>
        )}
      </section>

      {error && <div className="inline-error" role="alert">{error}</div>}
      <SuccessBanner message={notice} onDismiss={() => setNotice('')} />

      <form className="panel student-form" noValidate onSubmit={handleCreateMember}>
        <div className="panel-heading">
          <h2>Add Agent Under Agency</h2>
        </div>
        <div className="form-grid">
          <label className="form-field" htmlFor="member-name">
            <span>Full Name <b>*</b></span>
            <input
              id="member-name"
              type="text"
              value={formState.user_name}
              onChange={(e) => setFormState((prev) => ({ ...prev, user_name: e.target.value }))}
              placeholder="e.g. Priya Nair"
              required
            />
          </label>
          <label className="form-field" htmlFor="member-email">
            <span>Work Email <b>*</b></span>
            <input
              id="member-email"
              type="email"
              value={formState.user_email}
              onChange={(e) => setFormState((prev) => ({ ...prev, user_email: e.target.value }))}
              placeholder="counselor@agency.com"
              required
            />
          </label>
          <label className="form-field" htmlFor="member-password">
            <span>Initial Password <b>*</b></span>
            <div className="password-input-wrap">
              <input
                id="member-password"
                type={showPassword ? 'text' : 'password'}
                minLength={8}
                value={formState.user_password}
                onChange={(e) => setFormState((prev) => ({ ...prev, user_password: e.target.value }))}
                placeholder="Minimum 8 characters"
                required
              />
              <button
                type="button"
                className="password-toggle-btn"
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                onClick={() => setShowPassword((prev) => !prev)}
              >
                {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
              </button>
            </div>
          </label>
        </div>
        <div className="form-actions">
          <button type="submit" className="primary-button" disabled={creating}>
            {creating ? 'Adding…' : 'Add Agent'}
          </button>
        </div>
      </form>

      <section className="panel">
        <div className="panel-heading">
          <h2>Agents in This Agency ({members.length})</h2>
        </div>
        {members.length === 0 ? (
          <EmptyState title="No team members" description="Add your first agency counselor above." />
        ) : (
          <div className="table-scroll">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Email</th>
                  <th>Role</th>
                  <th>Status</th>
                  <th>Notes</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {members.map((member) => (
                  <tr key={member.id}>
                    <td><strong>{member.name || '—'}</strong></td>
                    <td>{member.email}</td>
                    <td>{member.role}</td>
                    <td>
                      <StatusBadge status={member.is_active ? 'active' : 'inactive'} />
                    </td>
                    <td>{member.deactivation_reason || '—'}</td>
                    <td>
                      {member.role === 'OWNER' ? (
                        <span className="muted-copy">Managed by Admin</span>
                      ) : member.is_active ? (
                        deactivatingId === member.id ? (
                          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center' }}>
                            <input
                              type="text"
                              value={deactivationReason}
                              onChange={(e) => setDeactivationReason(e.target.value)}
                              placeholder="Reason (min 5 chars)"
                              minLength={5}
                              style={{ minWidth: '180px' }}
                            />
                            <button
                              type="button"
                              className="primary-button compact-button"
                              disabled={updatingId === member.id}
                              onClick={() => handleToggleActive(member, false, deactivationReason)}
                            >
                              Confirm
                            </button>
                            <button
                              type="button"
                              className="secondary-button compact-button"
                              onClick={() => {
                                setDeactivatingId(null)
                                setDeactivationReason('')
                              }}
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            className="secondary-button compact-button"
                            onClick={() => {
                              setDeactivatingId(member.id)
                              setDeactivationReason('')
                            }}
                          >
                            Deactivate
                          </button>
                        )
                      ) : (
                        <button
                          type="button"
                          className="secondary-button compact-button"
                          disabled={updatingId === member.id}
                          onClick={() => handleToggleActive(member, true)}
                        >
                          Reactivate
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  )
}
