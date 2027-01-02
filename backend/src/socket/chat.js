import mongoose from 'mongoose'
import { errorResponse } from '../middleware/api.js'
import { isSessionActive, readSession, SESSION_COOKIE } from '../middleware/session.js'
import { Conversation } from '../models/Conversation.js'
import { MAX_CLIENT_ID_LENGTH, MAX_CONTENT_LENGTH } from '../models/Message.js'
import { User } from '../models/User.js'
import { saveMessage } from '../services/messages.js'
import { createPresence, userRoom } from './presence.js'
import { registerDeletion } from './deletion.js'
import { registerReceipts } from './receipts.js'
import { registerTyping } from './typing.js'

const MAX_TIMEOUT_MS = 2_147_483_647
const SEND_INTERVAL_MS = 10000
const SEND_LIMIT = 20

function sessionRoom(sessionId) {
  return 'session:' + sessionId
}

function rejectConnection(next, code, message) {
  const error = new Error(message)
  error.data = errorResponse(code, message)
  next(error)
}

function disconnectAtExpiry(socket, expiresAt) {
  let timer

  function schedule() {
    const remaining = expiresAt - Date.now()
    if (remaining <= 0) {
      socket.disconnect(true)
      return
    }
    timer = setTimeout(schedule, Math.min(remaining, MAX_TIMEOUT_MS))
    timer.unref()
  }

  socket.once('disconnect', () => clearTimeout(timer))
  schedule()
}

export function registerChatSockets(io, jwtSecret) {
  const presence = createPresence(io)
  const sendCounts = new Map()

  function allowSend(userId) {
    const count = sendCounts.get(userId) ?? 0
    if (count >= SEND_LIMIT) return false
    if (count === 0) {
      setTimeout(() => sendCounts.delete(userId), SEND_INTERVAL_MS).unref()
    }
    sendCounts.set(userId, count + 1)
    return true
  }

  io.use(async (socket, next) => {
    const session = readSession(socket.request.cookies?.[SESSION_COOKIE], jwtSecret)
    if (!session) return rejectConnection(next, 'UNAUTHENTICATED', 'Sign in to continue.')

    try {
      const user = await User.exists({ _id: session.userId })
      if (!user || !isSessionActive(session)) {
        return rejectConnection(next, 'UNAUTHENTICATED', 'Sign in to continue.')
      }
      socket.data.session = session
      next()
    } catch {
      console.error('Socket authentication failed.')
      rejectConnection(next, 'INTERNAL_ERROR', 'An unexpected error occurred.')
    }
  })

  io.on('connection', (socket) => {
    const session = socket.data.session
    const senderId = session.userId
    if (!isSessionActive(session)) {
      socket.disconnect(true)
      return
    }
    socket.join(sessionRoom(session.id))
    presence.track(socket, senderId)
    const stopTyping = registerTyping(socket, session)
    registerReceipts(socket, session)
    registerDeletion(socket, session)
    disconnectAtExpiry(socket, session.expiresAt)

    socket.on('message:send', async (...args) => {
      const acknowledge = args.pop()
      if (typeof acknowledge !== 'function') return
      const [payload] = args
      if (!isSessionActive(session)) {
        return acknowledge(errorResponse('UNAUTHENTICATED', 'Sign in to continue.'))
      }
      if (!allowSend(senderId)) {
        return acknowledge(errorResponse('MESSAGE_RATE_LIMITED', 'Too many messages. Try again shortly.'))
      }

      const { conversationId } = payload ?? {}
      if (typeof conversationId !== 'string' || !mongoose.isObjectIdOrHexString(conversationId)) {
        return acknowledge(errorResponse('INVALID_CONVERSATION_ID', 'Enter a valid conversation ID.'))
      }
      const clientMessageId = typeof payload.clientMessageId === 'string' ? payload.clientMessageId.trim() : ''
      if (!clientMessageId || clientMessageId.length > MAX_CLIENT_ID_LENGTH) {
        return acknowledge(errorResponse('INVALID_CLIENT_MESSAGE_ID', `Enter a client message ID of up to ${MAX_CLIENT_ID_LENGTH} characters.`))
      }
      const content = typeof payload.content === 'string' ? payload.content.trim() : ''
      if (!content) return acknowledge(errorResponse('EMPTY_MESSAGE', 'Enter a message before sending.'))
      if (content.length > MAX_CONTENT_LENGTH) {
        return acknowledge(errorResponse('MESSAGE_TOO_LONG', `Messages can be up to ${MAX_CONTENT_LENGTH} characters.`))
      }

      try {
        const conversation = await Conversation.findById(conversationId).select('participants')
        if (!conversation) {
          return acknowledge(errorResponse('CONVERSATION_NOT_FOUND', 'This conversation could not be found.'))
        }
        if (!conversation.participants.some(participant => participant.equals(senderId))) {
          return acknowledge(errorResponse('CONVERSATION_ACCESS_DENIED', 'You are not a member of this conversation.'))
        }
        const receiverId = conversation.participants.find(participant => !participant.equals(senderId)).toString()
        if (!socket.connected || !isSessionActive(session)) {
          return acknowledge(errorResponse('UNAUTHENTICATED', 'Sign in to continue.'))
        }

        const saved = await saveMessage({ conversationId, senderId, receiverId, clientMessageId, content })
        if (!saved) {
          return acknowledge(errorResponse('MESSAGE_ID_CONFLICT', 'This client message ID belongs to a different message.'))
        }

        acknowledge({ ok: true, message: saved.message })
        if (saved.created) {
          stopTyping(saved.message.conversationId)
          socket.to([userRoom(senderId), userRoom(receiverId)]).emit('message:new', saved.message)
        }
      } catch {
        console.error('Message send failed.')
        acknowledge(errorResponse('INTERNAL_ERROR', 'An unexpected error occurred.'))
      }
    })
  })

  return {
    disconnectSession: (sessionId) => io.in(sessionRoom(sessionId)).disconnectSockets(true),
    isUserOnline: presence.isUserOnline
  }
}
