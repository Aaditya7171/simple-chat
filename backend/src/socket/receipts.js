import mongoose from 'mongoose'
import { errorResponse } from '../middleware/api.js'
import { isSessionActive } from '../middleware/session.js'
import { Message } from '../models/Message.js'
import { userRoom } from './presence.js'

const MAX_MESSAGE_IDS = 100
const receiptFields = 'conversationId senderId deliveredAt readAt'

function isMessageId(value) {
  return typeof value === 'string' && mongoose.isObjectIdOrHexString(value)
}

function receiptStatus(message) {
  return {
    messageId: message.id,
    conversationId: message.conversationId.toString(),
    deliveredAt: message.deliveredAt ?? null,
    readAt: message.readAt ?? null
  }
}

export function registerReceipts(socket, session) {
  async function confirm({ read, payload, acknowledge }) {
    if (typeof acknowledge !== 'function') return
    if (!isSessionActive(session)) {
      return acknowledge(errorResponse('UNAUTHENTICATED', 'Sign in to continue.'))
    }

    const { conversationId, messageIds } = payload ?? {}
    if (!Array.isArray(messageIds) || messageIds.length === 0 ||
        messageIds.length > MAX_MESSAGE_IDS || !messageIds.every(isMessageId)) {
      return acknowledge(errorResponse('INVALID_MESSAGE_IDS', 'Provide between 1 and 100 valid message IDs.'))
    }
    if (read && !isMessageId(conversationId)) {
      return acknowledge(errorResponse('INVALID_CONVERSATION_ID', 'Enter a valid conversation ID.'))
    }

    const ids = [...new Set(messageIds.map(id => id.toLowerCase()))]
    const filter = { _id: { $in: ids }, receiverId: session.userId }
    if (read) filter.conversationId = conversationId

    try {
      let messages = await Message.find(filter).select(receiptFields + ' deletedAt deletedFor')
      if (messages.length !== ids.length) {
        return acknowledge(errorResponse('RECEIPT_ACCESS_DENIED', 'You can only confirm messages sent to you in this chat.'))
      }
      if (!socket.connected || !isSessionActive(session)) {
        return acknowledge(errorResponse('UNAUTHENTICATED', 'Sign in to continue.'))
      }

      filter.deletedAt = null
      filter.deletedFor = { $ne: session.userId }
      messages = messages.filter(message => !message.deletedAt && !message.deletedFor.includes(session.userId))
      const pending = messages.filter(message => !message.deliveredAt || (read && !message.readAt))
      const changedIds = new Set(pending.map(message => message.id))
      if (pending.length > 0) {
        const now = new Date()
        const fields = { deliveredAt: { $ifNull: ['$deliveredAt', '$readAt', now] } }
        if (read) fields.readAt = { $ifNull: ['$readAt', { $max: ['$deliveredAt', now] }] }
        await Message.updateMany({
          ...filter,
          _id: { $in: pending.map(message => message._id) }
        }, [{ $set: fields }], { updatePipeline: true, timestamps: false })
        messages = await Message.find(filter).select(receiptFields)
      }

      acknowledge({ ok: true, statuses: messages.map(receiptStatus) })
      if (read && pending.length) {
        socket.nsp.to(userRoom(session.userId)).emit('unread:changed')
      }
      for (const message of messages) {
        if (!changedIds.has(message.id)) continue
        socket.to([userRoom(message.senderId.toString()), userRoom(session.userId)])
          .emit('message:status', receiptStatus(message))
      }
    } catch {
      console.error('Could not save message receipts.')
      acknowledge(errorResponse('INTERNAL_ERROR', 'Could not save message receipts.'))
    }
  }

  socket.on('message:delivered', (payload, acknowledge) => confirm({ read: false, payload, acknowledge }))
  socket.on('message:read', (payload, acknowledge) => confirm({ read: true, payload, acknowledge }))
}
