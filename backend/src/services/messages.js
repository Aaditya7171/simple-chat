import { Conversation } from '../models/Conversation.js'
import { Message, publicMessage } from '../models/Message.js'

export async function saveMessage({ conversationId, senderId, receiverId, clientMessageId, content }) {
  let message
  let created = true
  try {
    message = await Message.create({ conversationId, senderId, receiverId, clientMessageId, content })
  } catch (error) {
    if (error.code !== 11000) throw error
    message = await Message.findOne({ senderId, clientMessageId }).orFail()
    if (message.deletedAt || message.deletedFor.includes(senderId) ||
        !message.conversationId.equals(conversationId) || message.content !== content) {
      return null
    }
    created = false
  }

  await Conversation.updateOne({
    _id: conversationId,
    $or: [
      { lastMessageAt: null },
      { lastMessageAt: { $lt: message.createdAt } },
      { lastMessageAt: message.createdAt, lastMessage: { $lt: message._id } }
    ]
  }, {
    $set: { lastMessage: message._id, lastMessageAt: message.createdAt, updatedAt: message.createdAt }
  }, { timestamps: false })

  return { message: publicMessage(message), created }
}
