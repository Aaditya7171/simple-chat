import { Router } from 'express'
import mongoose from 'mongoose'
import { sendError } from '../middleware/api.js'
import { requireSession } from '../middleware/session.js'
import { Conversation } from '../models/Conversation.js'
import { Message } from '../models/Message.js'
import { User, publicProfile } from '../models/User.js'
import { getMessageHistory } from './messageHistory.js'

const conversationDetails = [
  { path: 'participants', select: 'name email' },
  { path: 'lastMessage', select: 'senderId content createdAt deletedAt deletedFor' }
]

async function openConversation(firstUserId, secondUserId) {
  const participants = [firstUserId, secondUserId].sort()
  const participantKey = participants.join(':')
  const existing = await Conversation.findOne({ participantKey })
  if (existing) return existing

  try {
    return await Conversation.create({ participants, participantKey })
  } catch (error) {
    if (error.code !== 11000) throw error
    return Conversation.findOne({ participantKey }).orFail()
  }
}

async function conversationResponse(conversation, userId) {
  let { lastMessage } = conversation
  if (lastMessage?.deletedFor.includes(userId)) {
    lastMessage = await Message.findOne({ conversationId: conversation._id, deletedFor: { $ne: userId } })
      .sort({ createdAt: -1, _id: -1 })
  }
  return {
    id: conversation.id,
    participants: conversation.participants.map(publicProfile),
    lastMessage: lastMessage ? {
      id: lastMessage.id,
      senderId: lastMessage.senderId.toString(),
      content: lastMessage.deletedAt ? null : lastMessage.content,
      deletedAt: lastMessage.deletedAt ?? null,
      createdAt: lastMessage.createdAt
    } : null,
    createdAt: conversation.createdAt,
    updatedAt: conversation.updatedAt
  }
}

export function createConversationsRouter(jwtSecret) {
  const router = Router()

  router.use((_req, res, next) => {
    res.set('Cache-Control', 'no-store')
    next()
  })
  router.use(requireSession(jwtSecret))
  router.get('/unread-counts', async (req, res) => {
    const counts = await Message.aggregate([
      { $match: { receiverId: req.user._id, readAt: null, deletedAt: null, deletedFor: { $ne: req.user._id } } },
      { $group: { _id: '$conversationId', count: { $sum: 1 } } }
    ])
    const unreadCounts = Object.fromEntries(counts.map(row => [row._id.toString(), row.count]))
    res.json({ ok: true, unreadCounts })
  })

  router.get('/:id/messages', getMessageHistory)

  router.get('/', async (req, res) => {
    const conversations = await Conversation.find({ participants: req.user._id })
      .sort({ updatedAt: -1, _id: -1 })
      .populate(conversationDetails)
    const results = await Promise.all(conversations.map(chat => conversationResponse(chat, req.user._id)))
    res.json({ ok: true, conversations: results })
  })

  router.post('/', async (req, res) => {
    const userId = req.body?.userId
    if (typeof userId !== 'string' || !mongoose.isObjectIdOrHexString(userId)) {
      return sendError(res, 400, 'INVALID_USER_ID', 'Enter a valid user ID.')
    }
    if (userId.toLowerCase() === req.user.id) {
      return sendError(res, 400, 'SELF_CONVERSATION', 'Choose another user to start a conversation.')
    }

    const peer = await User.findById(userId).select('_id')
    if (!peer) {
      return sendError(res, 404, 'USER_NOT_FOUND', 'This user could not be found.')
    }

    const conversation = await openConversation(req.user.id, peer.id)
    await conversation.populate(conversationDetails)
    res.json({ ok: true, conversation: await conversationResponse(conversation, req.user._id) })
  })

  return router
}
