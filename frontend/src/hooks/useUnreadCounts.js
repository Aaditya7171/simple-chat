import { useEffect, useState } from 'react'
import { useSession } from '../context/SessionContext.jsx'
import { useSocket } from '../context/SocketContext.jsx'
import { requestJson } from '../lib/api.js'

export function useUnreadCounts() {
  const { user, clearSession } = useSession()
  const { socket, connectionVersion } = useSocket()
  const [counts, setCounts] = useState({})

  useEffect(() => {
    let controller
    let timer

    async function refresh() {
      controller?.abort()
      controller = new AbortController()
      const { signal } = controller
      try {
        const data = await requestJson('/api/conversations/unread-counts', { signal })
        if (!signal.aborted) setCounts(data.unreadCounts)
      } catch (error) {
        if (!signal.aborted && error.status === 401) clearSession()
      }
    }

    function scheduleRefresh() {
      clearTimeout(timer)
      timer = setTimeout(refresh, 100)
    }

    function onMessage(message) {
      if (message.receiverId === user.id) scheduleRefresh()
    }

    refresh()
    socket.on('message:new', onMessage)
    socket.on('message:deleted', scheduleRefresh)
    socket.on('unread:changed', scheduleRefresh)
    return () => {
      clearTimeout(timer)
      controller.abort()
      socket.off('message:new', onMessage)
      socket.off('message:deleted', scheduleRefresh)
      socket.off('unread:changed', scheduleRefresh)
    }
  }, [socket, connectionVersion, user.id, clearSession])

  return counts
}
