import { createContext, useCallback, useContext, useEffect, useState } from 'react'
import { postJson, requestJson } from '../lib/api.js'

const SessionContext = createContext(null)

export function SessionProvider({ children }) {
  const [user, setUser] = useState(null)
  const [loading, setLoading] = useState(true)
  const [restoreError, setRestoreError] = useState('')
  const clearSession = useCallback(() => setUser(null), [])

  useEffect(() => {
    const controller = new AbortController()

    async function restoreSession() {
      try {
        const session = await requestJson('/api/auth/me', { signal: controller.signal })
        if (!controller.signal.aborted) setUser(session.user)
      } catch (error) {
        if (!controller.signal.aborted && error.status !== 401) {
          setRestoreError('Could not check your session. Try signing in.')
        }
      } finally {
        if (!controller.signal.aborted) setLoading(false)
      }
    }

    restoreSession()
    return () => controller.abort()
  }, [])

  async function authenticate(mode, credentials) {
    const session = await postJson('/api/auth/' + mode, credentials)
    setRestoreError('')
    setUser(session.user)
  }

  async function signOut() {
    try {
      await postJson('/api/auth/logout')
    } catch (error) {
      if (error.status !== 401) throw error
    }
    clearSession()
  }

  return (
    <SessionContext.Provider value={{ user, loading, restoreError, authenticate, signOut, clearSession }}>
      {children}
    </SessionContext.Provider>
  )
}

export function useSession() {
  return useContext(SessionContext)
}
