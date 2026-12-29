import { Fragment, useCallback, useEffect, useRef, useState } from 'react'
import { Ban, Briefcase, Building2, Eye, EyeOff, GraduationCap, Menu, Plus } from 'lucide-react'

import GlobalAlertBar from '../../../components/GlobalAlertBar'
import { useAuth } from '../../../context/useAuth'
import { useSyncedError } from '../../../utils/alertBus'
import { countryOptions } from '../../../constants/countries'
import {
  createAdminAgency,
  createAdminUniversity,
  getAdminAgencies,
  getAdminSummary,
  getAdminUniversities,
  resetUniversityPassword,
  setAgencyActive,
  setUniversityStatus,
} from '../../../services/adminService'
import AdminSidebar from '../components/AdminSidebar'
import '../Admin.css'

const emptyUniversityForm = {
  name: '',
  user_name: '',
  user_email: '',
  user_password: '',
  country: '',
  city: '',
  status: 'ACTIVE',
}

const emptyAgentForm = {
  agency_name: '',
  name: '',
  email: '',
  password: '',
  country: '',
  city: '',
}

export default function AdminDashboard({ section = 'overview' }) {
  const { user } = useAuth()
  const [summary, setSummary] = useState(null)
  const [universities, setUniversities] = useState([])
  const [agents, setAgents] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [uniFormError, setUniFormError] = useState('')
  const [agentFormError, setAgentFormError] = useState('')
  const [successMessage, setSuccessMessage] = useState('')

  const [showUniForm, setShowUniForm] = useState(false)
  const [uniForm, setUniForm] = useState(emptyUniversityForm)
  const [savingUni, setSavingUni] = useState(false)

  const [showAgentForm, setShowAgentForm] = useState(false)
  const [agentForm, setAgentForm] = useState(emptyAgentForm)
  const [savingAgent, setSavingAgent] = useState(false)

  const [resetUniId, setResetUniId] = useState(null)
  const [resetPasswordValue, setResetPasswordValue] = useState('')
  const [suspendUniId, setSuspendUniId] = useState(null)
  const [suspendReason, setSuspendReason] = useState('')
  const [deactivateAgentId, setDeactivateAgentId] = useState(null)
  const [deactivateReason, setDeactivateReason] = useState('')
  const [uniSearch, setUniSearch] = useState('')
  const [uniStatusFilter, setUniStatusFilter] = useState('ALL')
  const [agentSearch, setAgentSearch] = useState('')
  const [agentStatusFilter, setAgentStatusFilter] = useState('ALL')
  const [expandedAgencyId, setExpandedAgencyId] = useState(null)
  const [busyId, setBusyId] = useState(null)
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const [showUniPw, setShowUniPw] = useState(false)
  const [showAgentPw, setShowAgentPw] = useState(false)

  useSyncedError(error || uniFormError || agentFormError, {
    title: 'Admin action error',
  })

  const loadData = useCallback(async ({ silent = false } = {}) => {
    if (!silent) setLoading(true)
    setError('')
    try {
      const [summaryData, uniData, agentData] = await Promise.all([
        getAdminSummary(),
        getAdminUniversities(),
        getAdminAgencies(),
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

  const hasLoadedRef = useRef(false)

  useEffect(() => {
    setError('')
    setUniFormError('')
    setAgentFormError('')
    setSuccessMessage('')
    setShowUniForm(false)
    setShowAgentForm(false)
    setResetUniId(null)
    setResetPasswordValue('')
    setSuspendUniId(null)
    setSuspendReason('')
    setDeactivateAgentId(null)
    setDeactivateReason('')

    if (!hasLoadedRef.current) {
      hasLoadedRef.current = true
      loadData()
    } else {
      loadData({ silent: true })
    }
  }, [section, loadData])

  async function handleCreateUniversity(event) {
    event.preventDefault()
    setUniFormError('')
    setSuccessMessage('')
    const name = uniForm.name.trim()
    const userName = uniForm.user_name.trim()
    const userEmail = uniForm.user_email.trim()
    if (!name) {
      setUniFormError('University name is required.')
      return
    }
    if (!userName) {
      setUniFormError('Contact / Admin name is required.')
      return
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(userEmail)) {
      setUniFormError('Enter a valid university login email address.')
      return
    }
    if (uniForm.user_password.length < 8) {
      setUniFormError('Initial password must be at least 8 characters.')
      return
    }
    setSavingUni(true)
    try {
      const created = await createAdminUniversity({
        ...uniForm,
        name,
        user_name: userName,
        user_email: userEmail,
        country: uniForm.country.trim(),
        city: uniForm.city.trim(),
      })
      setUniForm(emptyUniversityForm)
      setShowUniForm(false)
      setSuccessMessage(`University account "${created.name}" created.`)
      await loadData({ silent: true })
    } catch (requestError) {
      setUniFormError(requestError.message)
    } finally {
      setSavingUni(false)
    }
  }

  async function handleToggleUniversityStatus(university) {
    if (university.status === 'ACTIVE') {
      setResetUniId(null)
      setResetPasswordValue('')
      setSuspendUniId(university.id)
      setSuspendReason('')
      return
    }
    setBusyId(`uni-${university.id}`)
    setError('')
    setSuccessMessage('')
    try {
      await setUniversityStatus(university.id, 'ACTIVE')
      setSuccessMessage(`"${university.name}" status updated to ACTIVE.`)
      await loadData({ silent: true })
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setBusyId(null)
    }
  }

  async function handleConfirmSuspendUniversity(event, university) {
    event.preventDefault()
    if (suspendReason.trim().length < 5) {
      setError('Please enter a reason (at least 5 characters) before suspending this university.')
      return
    }
    setBusyId(`uni-${university.id}`)
    setError('')
    setSuccessMessage('')
    try {
      await setUniversityStatus(university.id, 'SUSPENDED', suspendReason.trim())
      setSuspendUniId(null)
      setSuspendReason('')
      setSuccessMessage(`"${university.name}" suspended.`)
      await loadData({ silent: true })
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setBusyId(null)
    }
  }

  async function handleResetUniversityPassword(event, universityId) {
    event.preventDefault()
    if (resetPasswordValue.length < 8) {
      setError('New password must be at least 8 characters.')
      return
    }
    setBusyId(`pw-${universityId}`)
    setError('')
    setSuccessMessage('')
    try {
      await resetUniversityPassword(universityId, resetPasswordValue)
      setResetUniId(null)
      setResetPasswordValue('')
      setSuccessMessage('University password reset successfully.')
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setBusyId(null)
    }
  }

  async function handleCreateAgent(event) {
    event.preventDefault()
    setAgentFormError('')
    setSuccessMessage('')
    const agencyName = agentForm.agency_name.trim()
    const ownerName = agentForm.name.trim()
    const ownerEmail = agentForm.email.trim()
    if (!agencyName) {
      setAgentFormError('Agency name is required.')
      return
    }
    if (!ownerName) {
      setAgentFormError('Agency owner name is required.')
      return
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(ownerEmail)) {
      setAgentFormError('Enter a valid owner login email address.')
      return
    }
    if (agentForm.password.length < 8) {
      setAgentFormError('Initial password must be at least 8 characters.')
      return
    }
    setSavingAgent(true)
    try {
      const created = await createAdminAgency({
        ...agentForm,
        agency_name: agencyName,
        name: ownerName,
        email: ownerEmail,
        country: agentForm.country.trim(),
        city: agentForm.city.trim(),
      })
      setAgentForm(emptyAgentForm)
      setShowAgentForm(false)
      setSuccessMessage(`Agency "${created.agency_title || created.name || created.email}" created.`)
      await loadData({ silent: true })
    } catch (requestError) {
      setAgentFormError(requestError.message)
    } finally {
      setSavingAgent(false)
    }
  }

  async function handleToggleAgentActive(agent) {
    if (agent.is_active) {
      setDeactivateAgentId(agent.id)
      setDeactivateReason('')
      return
    }
    setBusyId(`agent-${agent.id}`)
    setError('')
    setSuccessMessage('')
    try {
      await setAgencyActive(agent.id, true)
      setSuccessMessage(`Agency "${agent.agency_title || agent.name || agent.email}" activated.`)
      await loadData({ silent: true })
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setBusyId(null)
    }
  }

  async function handleConfirmDeactivateAgent(event, agent) {
    event.preventDefault()
    if (deactivateReason.trim().length < 5) {
      setError('Please enter a reason (at least 5 characters) before suspending this agency.')
      return
    }
    setBusyId(`agent-${agent.id}`)
    setError('')
    setSuccessMessage('')
    try {
      await setAgencyActive(agent.id, false, deactivateReason.trim())
      setDeactivateAgentId(null)
      setDeactivateReason('')
      setSuccessMessage(`Agency "${agent.agency_title || agent.name || agent.email}" suspended.`)
      await loadData({ silent: true })
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setBusyId(null)
    }
  }

  const filteredUniversities = universities.filter((uni) => {
    const matchesStatus = uniStatusFilter === 'ALL' || uni.status === uniStatusFilter
    const needle = uniSearch.trim().toLowerCase()
    const matchesSearch =
      !needle ||
      [uni.name, uni.login_name, uni.login_email, uni.official_email, uni.city, uni.country]
        .filter(Boolean)
        .some((field) => field.toLowerCase().includes(needle))
    return matchesStatus && matchesSearch
  })

  const filteredAgents = agents.filter((agent) => {
    const matchesStatus =
      agentStatusFilter === 'ALL' ||
      (agentStatusFilter === 'ACTIVE' && agent.is_active) ||
      (agentStatusFilter === 'INACTIVE' && !agent.is_active)
    const needle = agentSearch.trim().toLowerCase()
    const matchesSearch =
      !needle ||
      [agent.agency_title, agent.name, agent.email, agent.agency_country, agent.agency_city]
        .filter(Boolean)
        .some((field) => field.toLowerCase().includes(needle))
    return matchesStatus && matchesSearch
  })

  const statCards = [
    {
      title: 'Total Universities',
      value: summary?.total_universities ?? 0,
      description: `${summary?.active_universities ?? 0} active · ${summary?.pending_universities ?? 0} pending`,
      icon: Building2,
      color: 'green',
    },
    {
      title: 'Suspended Universities',
      value: summary?.suspended_universities ?? 0,
      description: 'Inactive university accounts',
      icon: Ban,
      color: 'red',
    },
    {
      title: 'Registered Agencies',
      value: summary?.total_agencies ?? summary?.total_agents ?? 0,
      description: `${summary?.active_agencies ?? 0} active · ${summary?.suspended_agencies ?? 0} suspended`,
      icon: Briefcase,
      color: 'blue',
    },
    {
      title: 'Students & Applications',
      value: `${summary?.total_students ?? 0} / ${summary?.total_applications ?? 0}`,
      description: 'Total students / applications',
      icon: GraduationCap,
      color: 'orange',
    },
  ]

  const pageTitle =
    section === 'universities'
      ? 'Universities'
      : section === 'agencies' || section === 'agents'
        ? 'Agencies'
        : 'Dashboard'

  return (
    <div className="admin-dashboard">
      <AdminSidebar open={sidebarOpen} onClose={() => setSidebarOpen(false)} />

      <main className="admin-main">
        <header className="admin-topbar">
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
            <button
              type="button"
              className="admin-mobile-menu-btn"
              aria-label="Open navigation"
              onClick={() => setSidebarOpen(true)}
            >
              <Menu size={19} />
            </button>
            <div>
              <span className="admin-top-label">ADMINISTRATION</span>
              <h1>{pageTitle}</h1>
            </div>
          </div>

          <div className="topbar-profile">
            <div className="admin-avatar">
              {(user?.name || user?.email || 'A').slice(0, 1).toUpperCase()}
            </div>
            <div>
              <strong>{user?.name || 'Admin'}</strong>
              <span>{user?.email || 'Administrator'}</span>
            </div>
          </div>
        </header>

        <GlobalAlertBar variant="admin" />

        <div className="admin-content">
          {error && (
            <div className="admin-alert" role="alert">
              {error}
            </div>
          )}

          {successMessage && (
            <div className="admin-success" role="status">
              {successMessage}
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
                      <p>Overview of EDUCONNECT universities, agencies, students and applications.</p>
                    </div>
                  </section>

                  <section className="statistics-grid">
                    {statCards.map((item) => {
                      const CardIcon = item.icon
                      return (
                        <div className="statistics-card" key={item.title}>
                          <div className="statistics-card-top">
                            <span>{item.title}</span>
                            <div className={`statistics-icon ${item.color}`}>
                              <CardIcon size={18} />
                            </div>
                          </div>
                          <h3>{item.value}</h3>
                          <p>{item.description}</p>
                        </div>
                      )
                    })}
                  </section>
                </>
              )}

              {(section === 'overview' || section === 'universities') && (
                <section className="university-table-section">
                  <div className="table-heading">
                    <div>
                      <h2>University Accounts</h2>
                      <p>Create university logins, activate/suspend access, or reset passwords.</p>
                    </div>
                    <button
                      type="button"
                      className="primary-button"
                      onClick={() => {
                        setShowUniForm((open) => !open)
                        setUniFormError('')
                      }}
                    >
                      {showUniForm ? 'Close Form' : (<><Plus size={15} /> Add University</>)}
                    </button>
                  </div>

                  {showUniForm && (
                    <form className="admin-form-card" noValidate onSubmit={handleCreateUniversity}>
                      <label className="admin-field" htmlFor="uni-name">
                        <span>University Name <b>*</b></span>
                        <input
                          id="uni-name"
                          required
                          placeholder="e.g. Oxford Institute"
                          value={uniForm.name}
                          onChange={(e) => setUniForm({ ...uniForm, name: e.target.value })}
                        />
                      </label>
                      <label className="admin-field" htmlFor="uni-user-name">
                        <span>Contact / Admin Name <b>*</b></span>
                        <input
                          id="uni-user-name"
                          required
                          placeholder="Primary contact name"
                          value={uniForm.user_name}
                          onChange={(e) => setUniForm({ ...uniForm, user_name: e.target.value })}
                        />
                      </label>
                      <label className="admin-field" htmlFor="uni-user-email">
                        <span>Login Email <b>*</b></span>
                        <input
                          id="uni-user-email"
                          required
                          type="email"
                          placeholder="admissions@university.edu"
                          value={uniForm.user_email}
                          onChange={(e) => setUniForm({ ...uniForm, user_email: e.target.value })}
                        />
                      </label>
                      <label className="admin-field" htmlFor="uni-user-password">
                        <span>Initial Password <b>*</b></span>
                        <div className="password-input-wrap">
                          <input
                            id="uni-user-password"
                            required
                            type={showUniPw ? 'text' : 'password'}
                            minLength={8}
                            placeholder="Minimum 8 characters"
                            value={uniForm.user_password}
                            onChange={(e) => setUniForm({ ...uniForm, user_password: e.target.value })}
                          />
                          <button
                            type="button"
                            className="password-toggle-btn"
                            aria-label={showUniPw ? 'Hide password' : 'Show password'}
                            onClick={() => setShowUniPw((p) => !p)}
                          >
                            {showUniPw ? <EyeOff size={16} /> : <Eye size={16} />}
                          </button>
                        </div>
                      </label>
                      <label className="admin-field" htmlFor="uni-country">
                        <span>Country</span>
                        <select
                          id="uni-country"
                          value={uniForm.country}
                          onChange={(e) => setUniForm({ ...uniForm, country: e.target.value })}
                        >
                          {countryOptions.map(([optValue, optLabel]) => (
                            <option key={optValue} value={optValue}>{optLabel}</option>
                          ))}
                        </select>
                      </label>
                      <label className="admin-field" htmlFor="uni-city">
                        <span>City</span>
                        <input
                          id="uni-city"
                          placeholder="City"
                          value={uniForm.city}
                          onChange={(e) => setUniForm({ ...uniForm, city: e.target.value })}
                        />
                      </label>
                      <label className="admin-field" htmlFor="uni-status">
                        <span>Account Status</span>
                        <select
                          id="uni-status"
                          value={uniForm.status}
                          onChange={(e) => setUniForm({ ...uniForm, status: e.target.value })}
                        >
                          <option value="ACTIVE">Active</option>
                          <option value="PENDING">Pending</option>
                          <option value="SUSPENDED">Suspended</option>
                        </select>
                      </label>

                      {uniFormError && (
                        <div className="admin-alert" role="alert">
                          {uniFormError}
                        </div>
                      )}

                      <div className="admin-form-actions">
                        <button type="submit" className="primary-button" disabled={savingUni}>
                          {savingUni ? 'Creating…' : 'Create University'}
                        </button>
                      </div>
                    </form>
                  )}

                  <div className="admin-toolbar">
                    <input
                      aria-label="Search universities"
                      placeholder="Search universities by name, email, or location…"
                      value={uniSearch}
                      onChange={(e) => setUniSearch(e.target.value)}
                    />
                    <select
                      aria-label="Filter universities by status"
                      value={uniStatusFilter}
                      onChange={(e) => setUniStatusFilter(e.target.value)}
                    >
                      <option value="ALL">All statuses</option>
                      <option value="ACTIVE">Active</option>
                      <option value="PENDING">Pending</option>
                      <option value="SUSPENDED">Suspended</option>
                    </select>
                  </div>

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
                        {filteredUniversities.length ? (
                          filteredUniversities.map((university) => {
                            const isToggling = busyId === `uni-${university.id}`
                            const isResetting = busyId === `pw-${university.id}`
                            return (
                              <tr key={university.id}>
                                <td className="university-name">{university.name}</td>
                                <td>
                                  <div>{university.login_email || university.official_email || '—'}</div>
                                  {university.login_name && (
                                    <small style={{ color: '#64748b' }}>{university.login_name}</small>
                                  )}
                                </td>
                                <td>{[university.city, university.country].filter(Boolean).join(', ') || '—'}</td>
                                <td>
                                  <span className={`status-badge ${university.status.toLowerCase()}`}>
                                    {university.status}
                                  </span>
                                  {university.status === 'SUSPENDED' && university.suspension_reason && (
                                    <div style={{ fontSize: '11px', color: '#b91c1c', marginTop: '4px' }}>
                                      Reason: {university.suspension_reason}
                                    </div>
                                  )}
                                </td>
                                <td>
                                  <div className="admin-actions-row">
                                    {suspendUniId === university.id ? (
                                      <form
                                        className="admin-reset-form"
                                        onSubmit={(e) => handleConfirmSuspendUniversity(e, university)}
                                      >
                                        <input
                                          aria-label={`Reason for suspending ${university.name}`}
                                          required
                                          minLength={5}
                                          placeholder="Suspension reason (min 5 chars)"
                                          value={suspendReason}
                                          onChange={(e) => setSuspendReason(e.target.value)}
                                        />
                                        <button
                                          type="submit"
                                          className="primary-button"
                                          disabled={isToggling}
                                        >
                                          {isToggling ? 'Suspending…' : 'Confirm'}
                                        </button>
                                        <button
                                          type="button"
                                          className="secondary-button"
                                          onClick={() => {
                                            setSuspendUniId(null)
                                            setSuspendReason('')
                                          }}
                                        >
                                          Cancel
                                        </button>
                                      </form>
                                    ) : (
                                      <button
                                        type="button"
                                        className="secondary-button"
                                        disabled={isToggling}
                                        onClick={() => handleToggleUniversityStatus(university)}
                                      >
                                        {isToggling
                                          ? 'Updating…'
                                          : university.status === 'ACTIVE'
                                            ? 'Suspend'
                                            : 'Activate'}
                                      </button>
                                    )}
                                    {resetUniId === university.id ? (
                                      <form
                                        className="admin-reset-form"
                                        onSubmit={(e) => handleResetUniversityPassword(e, university.id)}
                                      >
                                        <input
                                          aria-label={`New password for ${university.name}`}
                                          type="password"
                                          required
                                          minLength={8}
                                          placeholder="New password"
                                          value={resetPasswordValue}
                                          onChange={(e) => setResetPasswordValue(e.target.value)}
                                        />
                                        <button
                                          type="submit"
                                          className="primary-button"
                                          disabled={isResetting}
                                        >
                                          {isResetting ? 'Saving…' : 'Save'}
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
                                          setSuspendUniId(null)
                                          setSuspendReason('')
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
                            )
                          })
                        ) : (
                          <tr>
                            <td colSpan="5">
                              {universities.length
                                ? 'No universities match your search or filter.'
                                : 'No universities registered yet.'}
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </section>
              )}

              {(section === 'overview' || section === 'agencies' || section === 'agents') && (
                <section className="university-table-section">
                  <div className="table-heading">
                    <div>
                      <h2>Agencies</h2>
                      <p>Create agencies, activate or suspend access, and view agents under each agency.</p>
                    </div>
                    <button
                      type="button"
                      className="primary-button"
                      onClick={() => {
                        setShowAgentForm((open) => !open)
                        setAgentFormError('')
                      }}
                    >
                      {showAgentForm ? 'Close Form' : (<><Plus size={15} /> Add Agency</>)}
                    </button>
                  </div>

                  {showAgentForm && (
                    <form className="admin-form-card" noValidate onSubmit={handleCreateAgent}>
                      <label className="admin-field" htmlFor="agent-agency-name">
                        <span>Agency Name <b>*</b></span>
                        <input
                          id="agent-agency-name"
                          required
                          placeholder="e.g. Global Study Advisors"
                          value={agentForm.agency_name}
                          onChange={(e) => setAgentForm({ ...agentForm, agency_name: e.target.value })}
                        />
                      </label>
                      <label className="admin-field" htmlFor="agent-name">
                        <span>Agency Owner Name <b>*</b></span>
                        <input
                          id="agent-name"
                          required
                          placeholder="Owner full name"
                          value={agentForm.name}
                          onChange={(e) => setAgentForm({ ...agentForm, name: e.target.value })}
                        />
                      </label>
                      <label className="admin-field" htmlFor="agent-email">
                        <span>Owner Login Email <b>*</b></span>
                        <input
                          id="agent-email"
                          required
                          type="email"
                          placeholder="owner@agency.com"
                          value={agentForm.email}
                          onChange={(e) => setAgentForm({ ...agentForm, email: e.target.value })}
                        />
                      </label>
                      <label className="admin-field" htmlFor="agent-country">
                        <span>Country</span>
                        <select
                          id="agent-country"
                          value={agentForm.country}
                          onChange={(e) => setAgentForm({ ...agentForm, country: e.target.value })}
                        >
                          {countryOptions.map(([optValue, optLabel]) => (
                            <option key={optValue} value={optValue}>{optLabel}</option>
                          ))}
                        </select>
                      </label>
                      <label className="admin-field" htmlFor="agent-city">
                        <span>City</span>
                        <input
                          id="agent-city"
                          placeholder="e.g. Kochi"
                          value={agentForm.city}
                          onChange={(e) => setAgentForm({ ...agentForm, city: e.target.value })}
                        />
                      </label>
                      <label className="admin-field" htmlFor="agent-password">
                        <span>Initial Password <b>*</b></span>
                        <div className="password-input-wrap">
                          <input
                            id="agent-password"
                            required
                            type={showAgentPw ? 'text' : 'password'}
                            minLength={8}
                            placeholder="Minimum 8 characters"
                            value={agentForm.password}
                            onChange={(e) => setAgentForm({ ...agentForm, password: e.target.value })}
                          />
                          <button
                            type="button"
                            className="password-toggle-btn"
                            aria-label={showAgentPw ? 'Hide password' : 'Show password'}
                            onClick={() => setShowAgentPw((p) => !p)}
                          >
                            {showAgentPw ? <EyeOff size={16} /> : <Eye size={16} />}
                          </button>
                        </div>
                      </label>

                      {agentFormError && (
                        <div className="admin-alert" role="alert">
                          {agentFormError}
                        </div>
                      )}

                      <div className="admin-form-actions">
                        <button type="submit" className="primary-button" disabled={savingAgent}>
                          {savingAgent ? 'Creating…' : 'Create Agency'}
                        </button>
                      </div>
                    </form>
                  )}

                  <div className="admin-toolbar">
                    <input
                      aria-label="Search agencies"
                      placeholder="Search agencies by name, owner or email…"
                      value={agentSearch}
                      onChange={(e) => setAgentSearch(e.target.value)}
                    />
                    <select
                      aria-label="Filter agencies by status"
                      value={agentStatusFilter}
                      onChange={(e) => setAgentStatusFilter(e.target.value)}
                    >
                      <option value="ALL">All statuses</option>
                      <option value="ACTIVE">Active</option>
                      <option value="INACTIVE">Suspended</option>
                    </select>
                  </div>

                  <div className="table-responsive">
                    <table className="university-table">
                      <thead>
                        <tr>
                          <th>Agency</th>
                          <th>Owner</th>
                          <th>Email</th>
                          <th>Agents</th>
                          <th>Status</th>
                          <th>Action</th>
                        </tr>
                      </thead>
                      <tbody>
                        {filteredAgents.length ? (
                          filteredAgents.map((agent) => {
                            const isBusy = busyId === `agent-${agent.id}`
                            const isSelf = user?.id != null && agent.id === user.id
                            const isExpanded = expandedAgencyId === agent.id
                            const memberList = Array.isArray(agent.agents) ? agent.agents : []
                            return (
                              <Fragment key={agent.id}>
                                <tr>
                                  <td className="university-name">
                                    <div>{agent.agency_title || agent.name || '—'}</div>
                                    {(agent.agency_city || agent.agency_country || agent.agency_invite_code) && (
                                      <div style={{ fontSize: '11px', color: '#64748b' }}>
                                        {[
                                          [agent.agency_city, agent.agency_country].filter(Boolean).join(', '),
                                          agent.agency_invite_code ? `Code: ${agent.agency_invite_code}` : '',
                                        ]
                                          .filter(Boolean)
                                          .join(' · ')}
                                      </div>
                                    )}
                                  </td>
                                  <td>{agent.name || '—'}</td>
                                  <td>{agent.email}</td>
                                  <td>
                                    <button
                                      type="button"
                                      className="secondary-button"
                                      onClick={() =>
                                        setExpandedAgencyId(isExpanded ? null : agent.id)
                                      }
                                    >
                                      {agent.agents_count ?? memberList.length} agent
                                      {(agent.agents_count ?? memberList.length) === 1 ? '' : 's'} ·{' '}
                                      {isExpanded ? 'Hide' : 'View'}
                                    </button>
                                  </td>
                                  <td>
                                    <span className={`status-badge ${agent.is_active ? 'active' : 'suspended'}`}>
                                      {agent.agency_status || (agent.is_active ? 'ACTIVE' : 'SUSPENDED')}
                                    </span>
                                    {!agent.is_active && agent.deactivation_reason && (
                                      <div style={{ fontSize: '11px', color: '#b91c1c', marginTop: '4px' }}>
                                        Reason: {agent.deactivation_reason}
                                      </div>
                                    )}
                                  </td>
                                  <td>
                                    {deactivateAgentId === agent.id ? (
                                      <form
                                        className="admin-reset-form"
                                        onSubmit={(e) => handleConfirmDeactivateAgent(e, agent)}
                                      >
                                        <input
                                          aria-label={`Reason for suspending ${agent.agency_title || agent.name || agent.email}`}
                                          required
                                          minLength={5}
                                          placeholder="Suspension reason (min 5 chars)"
                                          value={deactivateReason}
                                          onChange={(e) => setDeactivateReason(e.target.value)}
                                        />
                                        <button
                                          type="submit"
                                          className="primary-button"
                                          disabled={isBusy}
                                        >
                                          {isBusy ? 'Saving…' : 'Confirm'}
                                        </button>
                                        <button
                                          type="button"
                                          className="secondary-button"
                                          onClick={() => {
                                            setDeactivateAgentId(null)
                                            setDeactivateReason('')
                                          }}
                                        >
                                          Cancel
                                        </button>
                                      </form>
                                    ) : (
                                      <button
                                        type="button"
                                        className="secondary-button"
                                        disabled={isBusy || isSelf}
                                        title={isSelf ? 'You cannot suspend your own account' : undefined}
                                        onClick={() => handleToggleAgentActive(agent)}
                                      >
                                        {isBusy
                                          ? 'Updating…'
                                          : agent.is_active
                                            ? 'Suspend'
                                            : 'Activate'}
                                      </button>
                                    )}
                                  </td>
                                </tr>
                                {isExpanded && (
                                  <tr>
                                    <td colSpan="6" style={{ background: '#f8fafc', padding: '12px 16px' }}>
                                      <strong>
                                        Agents under {agent.agency_title || agent.name} ({memberList.length})
                                      </strong>
                                      {memberList.length === 0 ? (
                                        <p style={{ margin: '6px 0 0', color: '#64748b' }}>
                                          No individual agents recorded under this agency yet.
                                        </p>
                                      ) : (
                                        <ul style={{ margin: '8px 0 0', paddingLeft: '18px', display: 'grid', gap: '4px' }}>
                                          {memberList.map((m) => (
                                            <li key={m.id}>
                                              <strong>{m.name || m.email}</strong> ({m.email}) — {m.role} ·{' '}
                                              {m.is_active ? 'ACTIVE' : 'INACTIVE'}
                                              {m.deactivation_reason ? ` (${m.deactivation_reason})` : ''}
                                            </li>
                                          ))}
                                        </ul>
                                      )}
                                    </td>
                                  </tr>
                                )}
                              </Fragment>
                            )
                          })
                        ) : (
                          <tr>
                            <td colSpan="6">
                              {agents.length
                                ? 'No agencies match your search or filter.'
                                : 'No agencies registered yet.'}
                            </td>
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
