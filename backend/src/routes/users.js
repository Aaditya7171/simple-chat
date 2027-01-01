import { Router } from 'express'
import mongoose from 'mongoose'
import { sendError } from '../middleware/api.js'
import { requireSession } from '../middleware/session.js'
import { MAX_EMAIL_LENGTH, User, publicProfile } from '../models/User.js'

export function createUsersRouter(jwtSecret, isUserOnline) {
  const router = Router()

  router.use((_req, res, next) => {
    res.set('Cache-Control', 'no-store')
    next()
  })
  router.use(requireSession(jwtSecret))

  router.get('/', async (req, res) => {
    const search = req.query.search ?? ''
    if (typeof search !== 'string' || search.length > MAX_EMAIL_LENGTH || search.includes('\0')) {
      return sendError(res, 400, 'INVALID_SEARCH', `Enter one search term of up to ${MAX_EMAIL_LENGTH} characters.`)
    }

    const filter = { _id: { $ne: req.user._id } }
    const term = search.trim()
    if (term) {
      const pattern = term.replace(/[.*+?^$(){}|[\]\\]/g, '\\$&')
      const match = { $regex: pattern, $options: 'i' }
      filter.$or = [{ name: match }, { email: match }]
    }

    const users = await User.find(filter).select('name email').sort({ name: 1, _id: 1 })
    res.json({ ok: true, users: users.map(publicProfile) })
  })

  router.get('/:userId', async (req, res) => {
    const { userId } = req.params
    if (!mongoose.isObjectIdOrHexString(userId)) {
      return sendError(res, 400, 'INVALID_USER_ID', 'Enter a valid user ID.')
    }

    const user = await User.findById(userId).select('name email lastSeen')
    if (!user) {
      return sendError(res, 404, 'USER_NOT_FOUND', 'This user could not be found.')
    }

    res.json({
      ok: true,
      user: { ...publicProfile(user), online: isUserOnline(user.id), lastSeen: user.lastSeen ?? null }
    })
  })

  return router
}
