import mongoose from 'mongoose'
import { isSessionActive } from '../middleware/session.js'
import { Conversation } from '../models/Conversation.js'
import { userRoom } from './presence.js'

const TYPING_TIMEOUT_MS = 4000

function readConversationId(payload) {
  const id = payload?.conversationId
  if (typeof id !== 'string' || !mongoose.isObjectIdOrHexString(id)) return null
  return id.toLowerCase()
}

export function registerTyping(socket, session) {
  const { userId } = session
  let active
  let pending
  let timeout

  function notify(event, { conversationId, peerId }) {
    socket.to(userRoom(peerId)).emit(event, { conversationId, userId })
  }

  function stopTyping(conversationId) {
    if (!conversationId || pending?.conversationId === conversationId) pending = null
    if (!active || (conversationId && active.conversationId !== conversationId)) return

    const previous = active
    active = null
    clearTimeout(timeout)
    socket.leave(previous.room)
    if (!socket.nsp.adapter.rooms.has(previous.room)) {
      notify('typing:stop', previous)
    }
  }

  function refreshTimeout(conversationId) {
    clearTimeout(timeout)
    timeout = setTimeout(() => stopTyping(conversationId), TYPING_TIMEOUT_MS)
    timeout.unref()
  }

  socket.on('typing:start', async (payload) => {
    const conversationId = readConversationId(payload)
    if (!conversationId || !isSessionActive(session)) return

    if (active?.conversationId === conversationId) {
      pending = null
      refreshTimeout(conversationId)
      return
    }
    if (pending?.conversationId === conversationId) return

    const request = { conversationId }
    pending = request
    try {
      const conversation = await Conversation.findOne({ _id: conversationId, participants: userId })
        .select('participants')
      if (!conversation || pending !== request || !socket.connected || !isSessionActive(session)) return

      const peerId = conversation.participants.find(participant => !participant.equals(userId))?.toString()
      if (!peerId) return

      stopTyping()
      const room = 'typing:' + userId + ':' + conversationId
      active = { conversationId, peerId, room }
      socket.join(room)
      if (socket.nsp.adapter.rooms.get(room)?.size === 1) {
        notify('typing:start', active)
      }
      refreshTimeout(conversationId)
    } catch {
      console.error('Could not check typing permissions.')
    } finally {
      if (pending === request) pending = null
    }
  })

  socket.on('typing:stop', (payload) => {
    const conversationId = readConversationId(payload)
    if (conversationId) stopTyping(conversationId)
  })

  socket.once('disconnecting', () => stopTyping())
  return stopTyping
}
