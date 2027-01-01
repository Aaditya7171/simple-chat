import mongoose from 'mongoose'

export const MAX_NAME_LENGTH = 100
export const MAX_EMAIL_LENGTH = 254
export const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

const userSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true, maxlength: MAX_NAME_LENGTH },
  email: {
    type: String,
    required: true,
    lowercase: true,
    trim: true,
    maxlength: MAX_EMAIL_LENGTH,
    match: EMAIL_PATTERN,
    unique: true
  },
  passwordHash: { type: String, required: true, select: false },
  lastSeen: { type: Date, default: null }
}, { timestamps: true })

export const User = mongoose.model('User', userSchema)

export function publicProfile(user) {
  return { id: user.id, name: user.name, email: user.email }
}
