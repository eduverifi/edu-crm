import { useCallback, useEffect, useState } from 'react'

import { useAuth } from '../../../context/useAuth'
import {
  createAdminAgent,
  createAdminUniversity,
  getAdminAgents,
  getAdminSummary,
  getAdminUniversities,
  resetUniversityPassword,
  setAgentActive,
  setUniversityStatus,
} from '../../../services/adminService'
import AdminSidebar from '../components/AdminSidebar'
import '../Admin.css'

const emptyUniversityForm = {
  name: '',
  user_name: '',
  user_email: '',
  user_password: '',
  official_email: '',
  phone_number: '',
  country: '',
  city: '',
  status: 'ACTIVE',
}

const emptyAgentForm = {
  name: '',
  email: '',
  password: '',
}

export default function AdminDashboard({ section = 'overview' }) {
  const { user } = useAuth()
  const [summary, setSummary] = useState(null)
  const [universities, setUniversities] = useState([])
  const [agents, setAgents] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const [showUniForm, setShowUniForm] = useState(false)
  const [uniForm, setUniForm] = useState(emptyUniversityForm)
  const [savingUni, setSavingUni] = useState(false)

  const [showAgentForm, setShowAgentForm] = useState(false)
  const [agentForm, setAgentForm] = useState(emptyAgentForm)
  const [savingAgent, setSavingAgent] = useState(false)

  const [resetUniId, setResetUniId] = useState(null)
  const [resetPasswordValue, setResetPasswordValue] = useState('')
  const [busyId, setBusyId] = useState(null)

  const loadData = useCallback(async ({ silent = false } = {}) => {
    if (!silent) setLoading(true)
    setError('')
    try {
      const [summaryData, uniData, agentData] = await Promise.all([
        getAdminSummary(),
        getAdminUniversities(),
        getAdminAgents(),
      ])
      setSummary(summaryData)
      setUniversities(uniData)
      setAgents(agentData)
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      if (!silent) setLoading(false)
    }
  }, [])

  useEffect(() => {
    loadData()
  }, [loadData])

  useEffect(() => {
    setError('')
    setShowUniForm(false)
    setShowAgentForm(false)
    setResetUniId(null)
    setResetPasswordValue('')
  }, [section])

  async function handleCreateUniversity(event) {
    event.preventDefault()
    setSavingUni(true)
    setError('')
    try {
      await createAdminUniversity(uniForm)
      setUniForm(emptyUniversityForm)
      setShowUniForm(false)
      await loadData({ silent: true })
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setSavingUni(false)
    }
  }

  async function handleToggleUniversityStatus(university) {
    const nextStatus = university.status === 'ACTIVE' ? 'SUSPENDED' : 'ACTIVE'
    setBusyId(`uni-${university.id}`)
    setError('')
    try {
      await setUniversityStatus(university.id, nextStatus)
      await loadData({ silent: true })
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setBusyId(null)
    }
  }

  async function handleResetUniversityPassword(event, universityId) {
    event.preventDefault()
    if (!resetPasswordValue) return
    setBusyId(`pw-${universityId}`)
    setError('')
    try {
      await resetUniversityPassword(universityId, resetPasswordValue)
      setResetUniId(null)
      setResetPasswordValue('')
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setBusyId(null)
    }
  }

  async function handleCreateAgent(event) {
    event.preventDefault()
    setSavingAgent(true)
    setError('')
    try {
      await createAdminAgent(agentForm)
      setAgentForm(emptyAgentForm)
      setShowAgentForm(false)
      await loadData({ silent: true })
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setSavingAgent(false)
    }
  }

  async function handleToggleAgentActive(agent) {
    setBusyId(`agent-${agent.id}`)
    setError('')
    try {
      await setAgentActive(agent.id, !agent.is_active)
      await loadData({ silent: true })
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setBusyId(null)
    }
  }

  const statCards = [
    {
      title: 'Total Universities',
      value: summary?.total_universities ?? 0,
      description: `${summary?.active_universities ?? 0} active · ${summary?.pending_universities ?? 0} pending`,
      icon: '🏛',
      color: 'green',
    },
    {
      title: 'Suspended Universities',
      value: summary?.suspended_universities ?? 0,
      description: 'Inactive university accounts',
      icon: '⊘',
      color: 'red',
    },
    {
      title: 'Registered Agents',
      value: summary?.total_agents ?? 0,
      description: 'Active & inactive agent accounts',
      icon: '👤',
      color: 'blue',
    },
    {
      title: 'Students & Applications',
      value: `${summary?.total_students ?? 0} / ${summary?.total_applications ?? 0}`,
      description: 'Total students / applications',
      icon: '📊',
      color: 'orange',
    },
  ]

  const pageTitle =
    section === 'universities'
      ? 'Universities'
      : section === 'agents'
        ? 'Agents'
        : 'Dashboard'

  return (
    <div className="admin-dashboard">
      <AdminSidebar />

      <main className="admin-main">
        <header className="admin-topbar">
          <div>
            <span className="admin-top-label">ADMINISTRATION</span>
            <h1>{pageTitle}</h1>
          </div>

          <div className="topbar-profile">
            <div className="admin-avatar">A</div>
            <div>
              <strong>{user?.name || 'Admin'}</strong>
              <span>{user?.email || 'Administrator'}</span>
            </div>
          </div>
        </header>

        <div className="admin-content">
          {error && (
            <div className="auth-alert" role="alert" style={{ marginBottom: '18px' }}>
              {error}
            </div>
          )}

          {loading ? (
            <p>Loading platform data…</p>
          ) : (
            <>
              {section === 'overview' && (
                <>
                  <section className="admin-welcome">
                    <div>
                      <h2>Welcome, {user?.name || 'Admin'}!</h2>
                      <p>Overview of EDUCONNECT universities, agents, students and applications.</p>
                    </div>
                  </section>

                  <section className="statistics-grid">
                    {statCards.map((item) => (
                      <div className="statistics-card" key={item.title}>
                        <div className="statistics-card-top">
                          <span>{item.title}</span>
                          <div className={`statistics-icon ${item.color}`}>{item.icon}</div>
                        </div>
                        <h3>{item.value}</h3>
                        <p>{item.description}</p>
                      </div>
                    ))}
                  </section>
                </>
              )}

              {(section === 'overview' || section === 'universities') && (
                <section className="university-table-section" style={{ marginBottom: '28px' }}>
                  <div className="table-heading">
                    <div>
                      <h2>University Accounts</h2>
                      <p>Create university logins, activate/suspend access, or reset passwords.</p>
                    </div>
                    <button
                      type="button"
                      className="primary-button"
                      onClick={() => setShowUniForm((open) => !open)}
                    >
                      {showUniForm ? 'Close Form' : '+ Add University'}
                    </button>
                  </div>

                  {showUniForm && (
                    <form
                      onSubmit={handleCreateUniversity}
                      style={{
                        maxWidth: '900px',
                        display: 'grid',
                        gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))',
                        gap: '12px',
                        marginBottom: '24px',
                        padding: '20px',
                        background: '#f7faf8',
                        borderRadius: '10px',
                        border: '1px solid #e2ebe5',
                      }}
                    >
                      <input
                        required
                        placeholder="University Name *"
                        value={uniForm.name}
                        onChange={(e) => setUniForm({ ...uniForm, name: e.target.value })}
                      />
                      <input
                        required
                        placeholder="Contact / Admin Name *"
                        value={uniForm.user_name}
                        onChange={(e) => setUniForm({ ...uniForm, user_name: e.target.value })}
                      />
                      <input
                        required
                        type="email"
                        placeholder="Login Email *"
                        value={uniForm.user_email}
                        onChange={(e) => setUniForm({ ...uniForm, user_email: e.target.value })}
                      />
                      <input
                        required
                        type="password"
                        minLength={8}
                        placeholder="Initial Password *"
                        value={uniForm.user_password}
                        onChange={(e) => setUniForm({ ...uniForm, user_password: e.target.value })}
                      />
                      <input
                        type="email"
                        placeholder="Official Email"
                        value={uniForm.official_email}
                        onChange={(e) => setUniForm({ ...uniForm, official_email: e.target.value })}
                      />
                      <input
                        placeholder="Country"
                        value={uniForm.country}
                        onChange={(e) => setUniForm({ ...uniForm, country: e.target.value })}
                      />
                      <input
                        placeholder="City"
                        value={uniForm.city}
                        onChange={(e) => setUniForm({ ...uniForm, city: e.target.value })}
                      />
                      <select
                        value={uniForm.status}
                        onChange={(e) => setUniForm({ ...uniForm, status: e.target.value })}
                      >
                        <option value="ACTIVE">Active</option>
                        <option value="PENDING">Pending</option>
                        <option value="SUSPENDED">Suspended</option>
                      </select>
                      {error && (
                        <div
                          role="alert"
                          style={{
                            gridColumn: '1 / -1',
                            padding: '10px 12px',
                            borderRadius: '6px',
                            background: '#fce9e8',
                            color: '#b44440',
                            fontSize: '13px',
                            fontWeight: 600,
                          }}
                        >
                          {error}
                        </div>
                      )}
                      <div style={{ gridColumn: '1 / -1', display: 'flex', justifyContent: 'flex-end' }}>
                        <button type="submit" className="primary-button" disabled={savingUni}>
                          {savingUni ? 'Creating…' : 'Create University'}
                        </button>
                      </div>
                    </form>
                  )}

                  <div className="table-responsive">
                    <table className="university-table">
                      <thead>
                        <tr>
                          <th>University Name</th>
                          <th>Login Email</th>
                          <th>Location</th>
                          <th>Status</th>
                          <th>Actions</th>
                        </tr>
                      </thead>
                      <tbody>
                        {universities.length ? (
                          universities.map((university) => (
                            <tr key={university.id}>
                              <td className="university-name">{university.name}</td>
                              <td>{university.login_email || university.official_email || '—'}</td>
                              <td>{[university.city, university.country].filter(Boolean).join(', ') || '—'}</td>
                              <td>
                                <span className={`status-badge ${university.status.toLowerCase()}`}>
                                  {university.status}
                                </span>
                              </td>
                              <td>
                                <div style={{ display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' }}>
                                  <button
                                    type="button"
                                    className="secondary-button"
                                    disabled={busyId === `uni-${university.id}`}
                                    onClick={() => handleToggleUniversityStatus(university)}
                                  >
                                    {university.status === 'ACTIVE' ? 'Suspend' : 'Activate'}
                                  </button>
                                  {resetUniId === university.id ? (
                                    <form
                                      onSubmit={(e) => handleResetUniversityPassword(e, university.id)}
                                      style={{ display: 'flex', gap: '6px', alignItems: 'center' }}
                                    >
                                      <input
                                        type="password"
                                        required
                                        minLength={8}
                                        placeholder="New password"
                                        value={resetPasswordValue}
                                        onChange={(e) => setResetPasswordValue(e.target.value)}
                                        style={{ width: '150px', minHeight: '32px', fontSize: '12px' }}
                                      />
                                      <button
                                        type="submit"
                                        className="primary-button"
                                        style={{ minHeight: '32px', padding: '0 10px' }}
                                        disabled={busyId === `pw-${university.id}`}
                                      >
                                        Save
                                      </button>
                                      <button
                                        type="button"
                                        className="secondary-button"
                                        onClick={() => {
                                          setResetUniId(null)
                                          setResetPasswordValue('')
                                        }}
                                      >
                                        Cancel
                                      </button>
                                    </form>
                                  ) : (
                                    <button
                                      type="button"
                                      className="secondary-button"
                                      onClick={() => {
                                        setResetUniId(university.id)
                                        setResetPasswordValue('')
                                      }}
                                    >
                                      Reset Password
                                    </button>
                                  )}
                                </div>
                              </td>
                            </tr>
                          ))
                        ) : (
                          <tr>
                            <td colSpan="5">No universities registered yet.</td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </section>
              )}

              {(section === 'overview' || section === 'agents') && (
                <section className="university-table-section">
                  <div className="table-heading">
                    <div>
                      <h2>Agent Accounts</h2>
                      <p>Create agent accounts and activate or deactivate their login access.</p>
                    </div>
                    <button
                      type="button"
                      className="primary-button"
                      onClick={() => setShowAgentForm((open) => !open)}
                    >
                      {showAgentForm ? 'Close Form' : '+ Add Agent'}
                    </button>
                  </div>

                  {showAgentForm && (
                    <form
                      onSubmit={handleCreateAgent}
                      style={{
                        maxWidth: '900px',
                        display: 'grid',
                        gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))',
                        gap: '12px',
                        marginBottom: '24px',
                        padding: '20px',
                        background: '#f7faf8',
                        borderRadius: '10px',
                        border: '1px solid #e2ebe5',
                      }}
                    >
                      <input
                        required
                        placeholder="Agent Full Name *"
                        value={agentForm.name}
                        onChange={(e) => setAgentForm({ ...agentForm, name: e.target.value })}
                      />
                      <input
                        required
                        type="email"
                        placeholder="Agent Email *"
                        value={agentForm.email}
                        onChange={(e) => setAgentForm({ ...agentForm, email: e.target.value })}
                      />
                      <input
                        required
                        type="password"
                        minLength={8}
                        placeholder="Initial Password *"
                        value={agentForm.password}
                        onChange={(e) => setAgentForm({ ...agentForm, password: e.target.value })}
                      />
                      {error && (
                        <div
                          role="alert"
                          style={{
                            gridColumn: '1 / -1',
                            padding: '10px 12px',
                            borderRadius: '6px',
                            background: '#fce9e8',
                            color: '#b44440',
                            fontSize: '13px',
                            fontWeight: 600,
                          }}
                        >
                          {error}
                        </div>
                      )}
                      <div style={{ gridColumn: '1 / -1', display: 'flex', justifyContent: 'flex-end' }}>
                        <button type="submit" className="primary-button" disabled={savingAgent}>
                          {savingAgent ? 'Creating…' : 'Create Agent'}
                        </button>
                      </div>
                    </form>
                  )}

                  <div className="table-responsive">
                    <table className="university-table">
                      <thead>
                        <tr>
                          <th>Name</th>
                          <th>Email</th>
                          <th>Status</th>
                          <th>Action</th>
                        </tr>
                      </thead>
                      <tbody>
                        {agents.length ? (
                          agents.map((agent) => (
                            <tr key={agent.id}>
                              <td className="university-name">{agent.name || '—'}</td>
                              <td>{agent.email}</td>
                              <td>
                                <span className={`status-badge ${agent.is_active ? 'active' : 'suspended'}`}>
                                  {agent.is_active ? 'ACTIVE' : 'INACTIVE'}
                                </span>
                              </td>
                              <td>
                                <button
                                  type="button"
                                  className="secondary-button"
                                  disabled={busyId === `agent-${agent.id}`}
                                  onClick={() => handleToggleAgentActive(agent)}
                                >
                                  {agent.is_active ? 'Deactivate' : 'Activate'}
                                </button>
                              </td>
                            </tr>
                          ))
                        ) : (
                          <tr>
                            <td colSpan="4">No agents registered yet.</td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </section>
              )}
            </>
          )}
        </div>
      </main>
    </div>
  )
}
