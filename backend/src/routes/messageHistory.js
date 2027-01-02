import mongoose from 'mongoose'
import { sendError } from '../middleware/api.js'
import { Conversation } from '../models/Conversation.js'
import { Message, publicMessage } from '../models/Message.js'

function encodeCursor(message) {
  const timestamp = message.createdAt.toISOString()
  return Buffer.from(timestamp + '|' + message.id).toString('base64url')
}

function decodeCursor(value) {
  if (typeof value !== 'string' || !/^[A-Za-z0-9_-]{1,100}$/.test(value)) return null

  const parts = Buffer.from(value, 'base64url').toString('utf8').split('|')
  if (parts.length !== 2) return null

  const [timestamp, id] = parts
  const createdAt = new Date(timestamp)
  if (!mongoose.isObjectIdOrHexString(id) || Number.isNaN(createdAt.getTime()) || createdAt.toISOString() !== timestamp) {
    return null
  }
  return { createdAt, id }
}

export async function getMessageHistory(req, res) {
  const { id } = req.params
  if (!mongoose.isObjectIdOrHexString(id)) {
    return sendError(res, 400, 'INVALID_CONVERSATION_ID', 'Enter a valid conversation ID.')
  }

  const rawLimit = req.query.limit ?? '30'
  if (typeof rawLimit !== 'string' || !/^[1-9]\d{0,2}$/.test(rawLimit) || Number(rawLimit) > 100) {
    return sendError(res, 400, 'INVALID_LIMIT', 'Limit must be an integer from 1 through 100.')
  }
  const limit = Number(rawLimit)

  const before = req.query.before
  const cursor = before === undefined ? null : decodeCursor(before)
  if (before !== undefined && !cursor) {
    return sendError(res, 400, 'INVALID_CURSOR', 'Use the cursor returned with message history.')
  }

  const pendingDelivery = req.query.pendingDelivery
  if (pendingDelivery !== undefined && pendingDelivery !== 'true') {
    return sendError(res, 400, 'INVALID_DELIVERY_FILTER', 'Use pendingDelivery=true to fetch pending deliveries.')
  }

  const conversation = await Conversation.findById(id).select('participants')
  if (!conversation) {
    return sendError(res, 404, 'CONVERSATION_NOT_FOUND', 'This conversation could not be found.')
  }
  if (!conversation.participants.some(participant => participant.equals(req.user._id))) {
    return sendError(res, 403, 'CONVERSATION_ACCESS_DENIED', 'You are not a member of this conversation.')
  }

  const filter = { conversationId: conversation._id, deletedFor: { $ne: req.user._id } }
  if (pendingDelivery === 'true') {
    filter.receiverId = req.user._id
    filter.deliveredAt = null
    filter.deletedAt = null
  }
  if (cursor) {
    filter.$or = [
      { createdAt: { $lt: cursor.createdAt } },
      { createdAt: cursor.createdAt, _id: { $lt: cursor.id } }
    ]
  }

  const messages = await Message.find(filter)
    .sort({ createdAt: -1, _id: -1 })
    .limit(limit + 1)
  const page = messages.slice(0, limit).reverse()
  const nextCursor = messages.length > limit ? encodeCursor(page[0]) : null
  res.json({ ok: true, messages: page.map(publicMessage), nextCursor })
}
