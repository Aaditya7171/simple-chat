import { useCallback, useEffect, useRef, useState } from 'react'
import { useSocket } from '../context/SocketContext.jsx'

const TYPING_IDLE_MS = 3000
const TYPING_REFRESH_MS = 1500

export function useTyping(conversationId, peerId) {
  const { socket } = useSocket()
  const [peerTyping, setPeerTyping] = useState(false)
  const lastStart = useRef(null)
  const idleTimer = useRef(null)

  const stopTyping = useCallback(() => {
    clearTimeout(idleTimer.current)
    if (lastStart.current !== null && socket.connected) {
      socket.emit('typing:stop', { conversationId })
    }
    lastStart.current = null
  }, [socket, conversationId])

  function updateTyping(value) {
    if (!socket.connected || !value.trim()) {
      stopTyping()
      return
    }

    const now = performance.now()
    if (lastStart.current === null || now - lastStart.current >= TYPING_REFRESH_MS) {
      socket.emit('typing:start', { conversationId })
      lastStart.current = now
    }
    clearTimeout(idleTimer.current)
    idleTimer.current = setTimeout(stopTyping, TYPING_IDLE_MS)
  }

  useEffect(() => {
    function matchesPeer(event) {
      return event.conversationId === conversationId && event.userId === peerId
    }

    function handleStart(event) {
      if (matchesPeer(event)) setPeerTyping(true)
    }

    function handleStop(event) {
      if (matchesPeer(event)) setPeerTyping(false)
    }

    function handleDisconnect() {
      stopTyping()
      setPeerTyping(false)
    }

    socket.on('typing:start', handleStart)
    socket.on('typing:stop', handleStop)
    socket.on('disconnect', handleDisconnect)

    return () => {
      stopTyping()
      socket.off('typing:start', handleStart)
      socket.off('typing:stop', handleStop)
      socket.off('disconnect', handleDisconnect)
    }
  }, [socket, conversationId, peerId, stopTyping])

  return { peerTyping, updateTyping, stopTyping }
}
