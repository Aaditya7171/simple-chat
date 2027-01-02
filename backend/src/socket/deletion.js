import mongoose from 'mongoose'
import { errorResponse } from '../middleware/api.js'
import { isSessionActive } from '../middleware/session.js'
import { Message } from '../models/Message.js'
import { userRoom } from './presence.js'

export function registerDeletion(socket, session) {
  socket.on('message:delete', async (payload, acknowledge) => {
    if (typeof acknowledge !== 'function') return
    if (!isSessionActive(session)) {
      return acknowledge(errorResponse('UNAUTHENTICATED', 'Sign in to continue.'))
    }
    const { messageId, scope } = payload ?? {}
    if (typeof messageId !== 'string' || !mongoose.isObjectIdOrHexString(messageId) ||
        !['me', 'everyone'].includes(scope)) {
      return acknowledge(errorResponse('INVALID_DELETION', 'Choose a message and a deletion option.'))
    }

    const { userId } = session
    const everyone = scope === 'everyone'
    const filter = everyone
      ? { _id: messageId, senderId: userId, deletedFor: { $ne: userId } }
      : { _id: messageId, $or: [{ senderId: userId }, { receiverId: userId }] }
    const update = everyone
      ? [{ $set: { content: null, deletedAt: { $ifNull: ['$deletedAt', '$$NOW'] } } }]
      : { $addToSet: { deletedFor: userId } }

    try {
      const message = await Message.findOneAndUpdate(filter, update, {
        returnDocument: 'after', updatePipeline: everyone
      }).select('conversationId receiverId deletedAt')
      if (!message) {
        return acknowledge(errorResponse('DELETE_ACCESS_DENIED', 'You cannot delete this message.'))
      }

      const event = { messageId: message.id, conversationId: message.conversationId.toString(), scope }
      const rooms = [userRoom(userId)]
      if (everyone) {
        event.deletedAt = message.deletedAt
        rooms.push(userRoom(message.receiverId.toString()))
      }
      socket.nsp.to(rooms).emit('message:deleted', event)
      acknowledge({ ok: true })
    } catch {
      console.error('Message deletion failed.')
      acknowledge(errorResponse('INTERNAL_ERROR', 'Could not delete the message.'))
    }
  })
}
