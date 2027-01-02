import { useEffect, useState } from 'react'
import { useSession } from '../context/SessionContext.jsx'
import { useSocket } from '../context/SocketContext.jsx'
import { requestJson } from '../lib/api.js'

export function useUserProfile(userId) {
  const { clearSession } = useSession()
  const { connected, onlineByUser } = useSocket()
  const [result, setResult] = useState(null)

  useEffect(() => {
    if (!userId) return
    const controller = new AbortController()

    async function loadProfile() {
      try {
        const data = await requestJson('/api/users/' + encodeURIComponent(userId), { signal: controller.signal })
        if (!controller.signal.aborted) setResult({ userId, profile: data.user })
      } catch (error) {
        if (controller.signal.aborted) return
        if (error.status === 401) {
          clearSession()
        } else {
          setResult({ userId, error: error.code ? error.message : 'Could not load this profile.' })
        }
      }
    }

    loadProfile()
    return () => controller.abort()
  }, [userId, connected, clearSession])

  const current = result?.userId === userId ? result : null
  return {
    profile: current?.profile,
    online: onlineByUser[userId] ?? current?.profile?.online,
    error: current?.error
  }
}
