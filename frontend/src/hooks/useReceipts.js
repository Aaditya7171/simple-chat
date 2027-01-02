import { useCallback, useEffect, useRef, useState } from 'react'
import { useSession } from '../context/SessionContext.jsx'
import { useSocket } from '../context/SocketContext.jsx'

const MAX_RECEIPT_IDS = 100

export function useReceipts(userId) {
  const { socket } = useSocket()
  const { clearSession } = useSession()
  const [statuses, setStatuses] = useState({})
  const savedStatuses = useRef({})
  const inFlight = useRef({ deliveredAt: new Set(), readAt: new Set() })

  const rememberStatuses = useCallback((incoming) => {
    const next = { ...savedStatuses.current }
    let changed = false
    for (const status of incoming) {
      const previous = next[status.messageId]
      const deliveredAt = previous?.deliveredAt ?? status.deliveredAt
      const readAt = previous?.readAt ?? status.readAt
      if (previous && previous.deliveredAt === deliveredAt && previous.readAt === readAt) continue
      next[status.messageId] = { deliveredAt, readAt }
      changed = true
    }
    if (changed) {
      savedStatuses.current = next
      setStatuses(next)
    }
  }, [])

  useEffect(() => {
    function receiveStatus(status) {
      rememberStatuses([status])
    }
    socket.on('message:status', receiveStatus)
    return () => socket.off('message:status', receiveStatus)
  }, [socket, rememberStatuses])

  const confirm = useCallback(async (messageIds, conversationId) => {
    const read = conversationId !== undefined
    const field = read ? 'readAt' : 'deliveredAt'
    const waiting = inFlight.current[field]
    const ids = [...new Set(messageIds)].filter(id => !savedStatuses.current[id]?.[field] && !waiting.has(id))
    for (let index = 0; index < ids.length && socket.connected; index += MAX_RECEIPT_IDS) {
      const batch = ids.slice(index, index + MAX_RECEIPT_IDS)
        .filter(id => !savedStatuses.current[id]?.[field] && !waiting.has(id))
      if (batch.length === 0) continue
      batch.forEach(id => waiting.add(id))
      try {
        const payload = read ? { conversationId, messageIds: batch } : { messageIds: batch }
        const event = read ? 'message:read' : 'message:delivered'
        const reply = await socket.timeout(5000).emitWithAck(event, payload)
        if (reply?.ok) rememberStatuses(reply.statuses)
        else if (socket.connected && reply?.error?.code === 'UNAUTHENTICATED') clearSession()
      } catch {
        return
      } finally {
        batch.forEach(id => waiting.delete(id))
      }
    }
  }, [socket, clearSession, rememberStatuses])

  const confirmDelivered = useCallback(messages => {
    const ids = messages.filter(message => message.receiverId === userId && !message.deletedAt && !message.deliveredAt)
      .map(message => message.id)
    return confirm(ids)
  }, [confirm, userId])

  const confirmRead = useCallback((conversationId, ids) => confirm(ids, conversationId), [confirm])

  return { statuses, confirmDelivered, confirmRead }
}
