import mongoose from 'mongoose'

const conversationSchema = new mongoose.Schema({
  participants: {
    type: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],
    required: true,
    validate: {
      validator: (ids) => ids.length === 2 && ids.every(Boolean) && !ids[0].equals(ids[1]),
      message: 'A direct conversation must have two distinct users.'
    }
  },
  participantKey: { type: String, required: true, unique: true },
  lastMessage: { type: mongoose.Schema.Types.ObjectId, ref: 'Message', default: null },
  lastMessageAt: { type: Date, default: null }
}, { timestamps: true })

conversationSchema.index({ participants: 1, updatedAt: -1 })

export const Conversation = mongoose.model('Conversation', conversationSchema)
