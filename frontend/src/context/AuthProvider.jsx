import { useCallback, useEffect, useState } from 'react'

import { AuthContext } from './authContext'
import { identifyCurrentRole } from '../services/authService'

export function AuthProvider({ children }) {
  const [session, setSession] = useState({
    loading: true,
    role: null,
    profile: null,
    user: null,
    error: null,
  })

  const refresh = useCallback(async () => {
    setSession((current) => ({ ...current, loading: true, error: null }))
    try {
      const identity = await identifyCurrentRole()
      setSession({ loading: false, ...identity, error: null })
    } catch (error) {
      setSession({
        loading: false,
        role: null,
        profile: null,
        user: null,
        error: error.message,
      })
    }
  }, [])

  useEffect(() => {
    refresh()
  }, [refresh])

  return (
    <AuthContext.Provider value={{ ...session, refresh }}>
      {children}
    </AuthContext.Provider>
  )
}
