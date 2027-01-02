import mongoose from 'mongoose'

export const MAX_CONTENT_LENGTH = 4000
export const MAX_CLIENT_ID_LENGTH = 128

const messageSchema = new mongoose.Schema({
  conversationId: { type: mongoose.Schema.Types.ObjectId, ref: 'Conversation', required: true },
  senderId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  receiverId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  clientMessageId: { type: String, required: true, trim: true, maxlength: MAX_CLIENT_ID_LENGTH },
  content: { type: String, required() { return !this.deletedAt }, trim: true, maxlength: MAX_CONTENT_LENGTH },
  deletedFor: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],
  deletedAt: { type: Date, default: null },
  deliveredAt: { type: Date, default: null },
  readAt: { type: Date, default: null }
}, { timestamps: true })

messageSchema.index({ senderId: 1, clientMessageId: 1 }, { unique: true })
messageSchema.index({ conversationId: 1, createdAt: -1, _id: -1 })
messageSchema.index({ receiverId: 1, readAt: 1, conversationId: 1 })

export const Message = mongoose.model('Message', messageSchema)

export function publicMessage(message) {
  return {
    id: message.id,
    conversationId: message.conversationId.toString(),
    senderId: message.senderId.toString(),
    receiverId: message.receiverId.toString(),
    clientMessageId: message.clientMessageId,
    content: message.deletedAt ? null : message.content,
    deletedAt: message.deletedAt ?? null,
    deliveredAt: message.deliveredAt ?? null,
    readAt: message.readAt ?? null,
    createdAt: message.createdAt
  }
}
