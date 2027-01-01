import { createHash } from 'node:crypto'
import jwt from 'jsonwebtoken'
import mongoose from 'mongoose'
import { User } from '../models/User.js'
import { sendError } from './api.js'

export const SESSION_COOKIE = 'simple_chat_session'
const revokedSessions = new Map()

export function isSessionActive(session) {
  return session.expiresAt > Date.now() && !revokedSessions.has(session.id)
}

export function revokeSession(session) {
  const now = Date.now()
  for (const [id, expiresAt] of revokedSessions) {
    if (expiresAt <= now) revokedSessions.delete(id)
  }
  revokedSessions.set(session.id, session.expiresAt)
}

export function readSession(token, jwtSecret) {
  if (typeof token !== 'string') return null

  try {
    const claims = jwt.verify(token, jwtSecret, { algorithms: ['HS256'] })
    if (typeof claims.exp !== 'number' || !mongoose.isObjectIdOrHexString(claims.sub)) {
      return null
    }
    const session = {
      id: createHash('sha256').update(token).digest('hex'),
      userId: claims.sub.toLowerCase(),
      expiresAt: claims.exp * 1000
    }
    return isSessionActive(session) ? session : null
  } catch {
    return null
  }
}

export function requireSession(jwtSecret) {
  return async (req, res, next) => {
    const session = readSession(req.cookies[SESSION_COOKIE], jwtSecret)
    const user = session ? await User.findById(session.userId).select('name email') : null
    if (!user || !isSessionActive(session)) {
      return sendError(res, 401, 'UNAUTHENTICATED', 'Sign in to continue.')
    }

    req.user = user
    req.session = session
    next()
  }
}
