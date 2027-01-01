import jwt from 'jsonwebtoken'
import mongoose from 'mongoose'
import { User } from '../models/User.js'
import { sendError } from './api.js'

export const SESSION_COOKIE = 'simple_chat_session'

function getSessionUserId(token, jwtSecret) {
  if (typeof token !== 'string') return null

  try {
    const session = jwt.verify(token, jwtSecret, { algorithms: ['HS256'] })
    if (typeof session.exp === 'number' && mongoose.isObjectIdOrHexString(session.sub)) {
      return session.sub
    }
  } catch {
    return null
  }
  return null
}

export function requireSession(jwtSecret) {
  return async (req, res, next) => {
    const userId = getSessionUserId(req.cookies[SESSION_COOKIE], jwtSecret)
    const user = userId ? await User.findById(userId).select('name email') : null
    if (!user) {
      return sendError(res, 401, 'UNAUTHENTICATED', 'Sign in to continue.')
    }

    req.user = user
    next()
  }
}
