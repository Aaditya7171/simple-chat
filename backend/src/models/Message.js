import mongoose from 'mongoose'

const messageSchema = new mongoose.Schema({
  conversationId: { type: mongoose.Schema.Types.ObjectId, ref: 'Conversation', required: true },
  senderId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  receiverId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  clientMessageId: { type: String, required: true, trim: true },
  content: { type: String, required: true, trim: true },
  deliveredAt: { type: Date, default: null },
  readAt: { type: Date, default: null }
}, { timestamps: true })

messageSchema.index({ senderId: 1, clientMessageId: 1 }, { unique: true })
messageSchema.index({ conversationId: 1, createdAt: -1, _id: -1 })

export const Message = mongoose.model('Message', messageSchema)

export function publicMessage(message) {
  return {
    id: message.id,
    conversationId: message.conversationId.toString(),
    senderId: message.senderId.toString(),
    receiverId: message.receiverId.toString(),
    clientMessageId: message.clientMessageId,
    content: message.content,
    deliveredAt: message.deliveredAt ?? null,
    readAt: message.readAt ?? null,
    createdAt: message.createdAt
  }
}
