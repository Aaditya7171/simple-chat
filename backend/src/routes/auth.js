import { randomUUID } from 'node:crypto'
import bcrypt from 'bcrypt'
import { Router } from 'express'
import { rateLimit } from 'express-rate-limit'
import jwt from 'jsonwebtoken'
import { sendError } from '../middleware/api.js'
import { requireSession, revokeSession, SESSION_COOKIE } from '../middleware/session.js'
import { EMAIL_PATTERN, MAX_EMAIL_LENGTH, MAX_NAME_LENGTH, User, publicProfile } from '../models/User.js'

function readCredentials(body) {
  const email = typeof body?.email === 'string' ? body.email.trim().toLowerCase() : ''
  const password = body?.password
  if (email.length > MAX_EMAIL_LENGTH || !EMAIL_PATTERN.test(email)) {
    return { error: 'Enter a valid email address.' }
  }
  if (typeof password !== 'string' || !password.trim() || Buffer.byteLength(password, 'utf8') > 72) {
    return { error: 'Enter a password of up to 72 UTF-8 bytes.' }
  }
  return { email, password }
}

export function createAuthRouter({ jwtSecret, sessionSeconds, bcryptRounds, nodeEnv }, disconnectSession) {
  const router = Router()
  const authenticate = requireSession(jwtSecret)
  const cookieOptions = {
    httpOnly: true,
    sameSite: 'lax',
    secure: nodeEnv === 'production',
    path: '/'
  }
  const limitLogin = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 10,
    skipSuccessfulRequests: true,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    handler: (_req, res) => sendError(res, 429, 'LOGIN_RATE_LIMITED', 'Too many sign-in attempts. Try again later.')
  })

  function sendSession(res, user, status) {
    const token = jwt.sign({ sub: user.id }, jwtSecret, {
      algorithm: 'HS256',
      expiresIn: sessionSeconds,
      jwtid: randomUUID()
    })
    res.cookie(SESSION_COOKIE, token, { ...cookieOptions, maxAge: sessionSeconds * 1000 })
    return res.status(status).json({ ok: true, user: publicProfile(user) })
  }

  router.use((_req, res, next) => {
    res.set('Cache-Control', 'no-store')
    next()
  })

  router.post('/register', async (req, res) => {
    const name = typeof req.body?.name === 'string' ? req.body.name.trim() : ''
    if (!name || name.length > MAX_NAME_LENGTH) {
      return sendError(res, 400, 'INVALID_NAME', `Enter a name of up to ${MAX_NAME_LENGTH} characters.`)
    }
    const { email, password, error } = readCredentials(req.body)
    if (error) return sendError(res, 400, 'INVALID_CREDENTIALS', error)

    const passwordHash = await bcrypt.hash(password, bcryptRounds)
    try {
      const user = await User.create({ name, email, passwordHash })
      return sendSession(res, user, 201)
    } catch (error) {
      if (error.code === 11000) {
        return sendError(res, 409, 'EMAIL_IN_USE', 'This email is already registered.')
      }
      throw error
    }
  })

  router.post('/login', limitLogin, async (req, res) => {
    const { email, password, error } = readCredentials(req.body)
    if (error) return sendError(res, 400, 'INVALID_CREDENTIALS', error)

    const user = await User.findOne({ email }).select('+passwordHash')
    if (!user || !(await bcrypt.compare(password, user.passwordHash))) {
      return sendError(res, 401, 'INVALID_LOGIN', 'Email or password is incorrect.')
    }
    return sendSession(res, user, 200)
  })

  router.get('/me', authenticate, (req, res) => {
    res.json({ ok: true, user: publicProfile(req.user) })
  })

  router.post('/logout', authenticate, (req, res) => {
    revokeSession(req.session)
    disconnectSession(req.session.id)
    res.clearCookie(SESSION_COOKIE, cookieOptions)
    res.json({ ok: true })
  })

  return router
}
