import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { after, before, test } from 'node:test'
import { setTimeout as delay } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'
import jwt from 'jsonwebtoken'
import { MongoMemoryServer } from 'mongodb-memory-server-core'
import mongoose from 'mongoose'
import { io } from 'socket.io-client'
import request from 'supertest'
import { createChatServer } from '../src/app.js'
import { SESSION_COOKIE } from '../src/middleware/session.js'
import { Conversation } from '../src/models/Conversation.js'
import { Message } from '../src/models/Message.js'
import { User } from '../src/models/User.js'

const origin = 'http://localhost:5173'
const jwtSecret = randomUUID()
let database
let server

before(async () => {
  database = await MongoMemoryServer.create({
    binary: { downloadDir: fileURLToPath(new URL('../.cache/mongodb-binaries', import.meta.url)) }
  })
  await mongoose.connect(database.getUri('chat_tests'))
  await Promise.all([User.init(), Conversation.init(), Message.init()])

  server = createChatServer({
    clientOrigin: origin,
    nodeEnv: 'test',
    jwtSecret,
    sessionSeconds: 3600,
    bcryptRounds: 10
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
})

after(async () => {
  try {
    if (server?.listening) {
      await new Promise((resolve, reject) => {
        server.close((error) => error ? reject(error) : resolve())
      })
    }
    await mongoose.disconnect()
  } finally {
    await database?.stop()
  }
})

function sessionCookie(response) {
  return response.headers['set-cookie'][0].split(';')[0]
}

async function register(name) {
  const agent = request.agent(server)
  const credentials = {
    email: randomUUID() + '@example.invalid',
    password: randomUUID()
  }
  const response = await agent.post('/api/auth/register').set('Origin', origin)
    .send({ name, ...credentials }).expect(201)
  return { agent, user: response.body.user, cookie: sessionCookie(response), credentials }
}

async function openChat(account, peer) {
  const response = await account.agent.post('/api/conversations').set('Origin', origin)
    .send({ userId: peer.user.id }).expect(200)
  return response.body.conversation.id
}

function socketEvent(socket, name) {
  return once(socket, name, { signal: AbortSignal.timeout(5000) }).then(([payload]) => payload)
}

function createSocket(t, cookie, clientOrigin = origin) {
  const socket = io('http://127.0.0.1:' + server.address().port, {
    autoConnect: false,
    reconnection: false,
    transports: ['websocket'],
    extraHeaders: { Cookie: cookie, Origin: clientOrigin }
  })
  t.after(() => { socket.disconnect() })
  return socket
}

async function connectSocket(t, cookie) {
  const socket = createSocket(t, cookie)
  const connected = socketEvent(socket, 'connect')
  socket.connect()
  await connected
  return socket
}

async function waitForLastSeen(userId, lastSeen = { $ne: null }) {
  for (let attempt = 0; attempt < 50; attempt++) {
    if (await User.exists({ _id: userId, lastSeen })) return
    await delay(20)
  }
  assert.fail('MongoDB should store the last seen time')
}

test('login restores the profile and logout invalidates that session', { timeout: 10000 }, async () => {
  const { user, credentials } = await register('Maya')
  const agent = request.agent(server)

  const login = await agent.post('/api/auth/login').set('Origin', origin)
    .send({ ...credentials, email: credentials.email.toUpperCase() }).expect(200)
  assert.deepEqual(login.body.user, user)
  assert.deepEqual(Object.keys(login.body.user).sort(), ['email', 'id', 'name'])
  assert.match(login.headers['set-cookie'][0], /; HttpOnly/i)
  assert.match(login.headers['set-cookie'][0], /; SameSite=Lax/i)

  await agent.get('/api/auth/me').expect(200, { ok: true, user })
  await agent.post('/api/auth/logout').set('Origin', origin).expect(200, { ok: true })
  await agent.get('/api/auth/me').expect(401)
  const oldSession = await request(server).get('/api/auth/me')
    .set('Cookie', sessionCookie(login)).expect(401)
  assert.equal(oldSession.body.error.code, 'UNAUTHENTICATED')
})

test('only chat members can page history, even when messages have the same timestamp', { timeout: 10000 }, async () => {
  const maya = await register('Maya')
  const arjun = await register('Arjun')
  const outsider = await register('Devon')
  const [conversationId, sameId] = await Promise.all([openChat(maya, arjun), openChat(arjun, maya)])
  assert.equal(sameId, conversationId)

  const createdAt = new Date('2026-01-01T12:00:00.000Z')
  const messages = await Message.insertMany(['First', 'Second', 'Third'].map(content => ({
    conversationId,
    senderId: maya.user.id,
    receiverId: arjun.user.id,
    clientMessageId: randomUUID(),
    content,
    createdAt
  })))
  const history = '/api/conversations/' + conversationId + '/messages'

  await request(server).get(history).expect(401)
  const denied = await outsider.agent.get(history).expect(403)
  assert.equal(denied.body.error.code, 'CONVERSATION_ACCESS_DENIED')

  const newest = await arjun.agent.get(history).query({ limit: 2 }).expect(200)
  assert.deepEqual(newest.body.messages.map(message => message.id), messages.slice(1).map(message => message.id))
  assert.ok(newest.body.nextCursor)
  const older = await maya.agent.get(history).query({ limit: 2, before: newest.body.nextCursor }).expect(200)
  assert.deepEqual(older.body.messages.map(message => message.id), [messages[0].id])
  assert.equal(older.body.nextCursor, null)
})

test('concurrent retries save and deliver a message once, and logout closes both session tabs', { timeout: 10000 }, async (t) => {
  const maya = await register('Maya')
  const arjun = await register('Arjun')
  const conversationId = await openChat(maya, arjun)
  const sender = await connectSocket(t, maya.cookie)
  const otherTab = await connectSocket(t, maya.cookie)
  const recipient = await connectSocket(t, arjun.cookie)
  const receivedIds = []
  recipient.on('message:new', message => receivedIds.push(message.id))

  const payload = { conversationId, clientMessageId: randomUUID(), content: 'Hello, Arjun' }
  const delivery = socketEvent(recipient, 'message:new')
  const [first, retry, delivered] = await Promise.all([
    sender.timeout(5000).emitWithAck('message:send', payload),
    otherTab.timeout(5000).emitWithAck('message:send', payload),
    delivery
  ])
  assert.equal(first.ok, true)
  assert.deepEqual(retry, first)
  assert.deepEqual(delivered, first.message)
  assert.equal(await Message.countDocuments({ conversationId, clientMessageId: payload.clientMessageId }), 1)

  const conflict = await sender.timeout(5000).emitWithAck('message:send', { ...payload, content: 'Changed' })
  assert.equal(conflict.error.code, 'MESSAGE_ID_CONFLICT')
  const followUp = socketEvent(recipient, 'message:new')
  const [second] = await Promise.all([
    sender.timeout(5000).emitWithAck('message:send', { ...payload, clientMessageId: randomUUID() }),
    followUp
  ])
  assert.equal(second.ok, true)
  assert.deepEqual(receivedIds, [first.message.id, second.message.id])

  const disconnected = Promise.all([socketEvent(sender, 'disconnect'), socketEvent(otherTab, 'disconnect')])
  const login = await request(server).post('/api/auth/login').set('Origin', origin)
    .send(maya.credentials).expect(200)
  const separateSession = await connectSocket(t, sessionCookie(login))
  const [reasons] = await Promise.all([
    disconnected,
    maya.agent.post('/api/auth/logout').set('Origin', origin).expect(200)
  ])
  assert.deepEqual(reasons, ['io server disconnect', 'io server disconnect'])
  const revoked = createSocket(t, maya.cookie)
  const rejected = await socketEvent(revoked.connect(), 'connect_error')
  assert.equal(rejected.data.error.code, 'UNAUTHENTICATED')
  assert.equal(separateSession.connected, true)
  assert.equal(recipient.connected, true)
  recipient.disconnect()
  await waitForLastSeen(arjun.user.id)
})

test('typing clears on tab close and presence saves lastSeen after the final tab closes', { timeout: 10000 }, async (t) => {
  const maya = await register('Maya')
  const arjun = await register('Arjun')
  const conversationId = await openChat(maya, arjun)
  const observer = await connectSocket(t, arjun.cookie)

  const online = socketEvent(observer, 'user:online')
  const firstTab = await connectSocket(t, maya.cookie)
  assert.deepEqual(await online, { userId: maya.user.id })
  const secondTab = await connectSocket(t, maya.cookie)
  const profilePath = '/api/users/' + maya.user.id

  const started = socketEvent(observer, 'typing:start')
  firstTab.emit('typing:start', { conversationId })
  assert.deepEqual(await started, { conversationId, userId: maya.user.id })
  const stopped = socketEvent(observer, 'typing:stop')
  firstTab.disconnect()
  assert.deepEqual(await stopped, { conversationId, userId: maya.user.id })
  const stillOnline = await arjun.agent.get(profilePath).expect(200)
  assert.equal(stillOnline.body.user.online, true)
  assert.equal(stillOnline.body.user.lastSeen, null)

  const offline = socketEvent(observer, 'user:offline')
  secondTab.disconnect()
  const { userId, lastSeen } = await offline
  assert.equal(userId, maya.user.id)
  const expectedTime = new Date(lastSeen)
  assert.ok(Number.isFinite(expectedTime.getTime()))
  await waitForLastSeen(userId, expectedTime)
  const profile = await arjun.agent.get(profilePath).expect(200)
  assert.equal(profile.body.user.online, false)
  assert.equal(profile.body.user.lastSeen, lastSeen)
  observer.disconnect()
  await waitForLastSeen(arjun.user.id)
})

test('receipts are recipient-only, persistent, and never regress', { timeout: 10000 }, async (t) => {
  const maya = await register('Maya')
  const arjun = await register('Arjun')
  const devon = await register('Devon')
  const conversationId = await openChat(maya, arjun)
  const otherChat = await openChat(maya, devon)
  const sender = await connectSocket(t, maya.cookie)
  const outsider = await connectSocket(t, devon.cookie)

  async function send(chat, content) {
    const reply = await sender.timeout(5000).emitWithAck('message:send', {
      conversationId: chat, clientMessageId: randomUUID(), content
    })
    assert.equal(reply.ok, true)
    assert.equal(reply.message.deliveredAt, null)
    assert.equal(reply.message.readAt, null)
    return reply.message.id
  }

  const first = await send(conversationId, 'First offline message')
  const second = await send(conversationId, 'Second offline message')
  const other = await send(otherChat, 'Message for Devon')
  const path = '/api/conversations/' + conversationId + '/messages'
  const pending = await arjun.agent.get(path).query({ pendingDelivery: true, limit: 1 }).expect(200)
  assert.deepEqual(pending.body.messages.map(message => message.id), [second])
  const older = await arjun.agent.get(path)
    .query({ pendingDelivery: true, before: pending.body.nextCursor }).expect(200)
  assert.deepEqual(older.body.messages.map(message => message.id), [first])
  await maya.agent.get(path).query({ pendingDelivery: true }).expect(200, { ok: true, messages: [], nextCursor: null })
  await devon.agent.get(path).query({ pendingDelivery: true }).expect(403)

  const recipient = await connectSocket(t, arjun.cookie)
  const outsiderStatuses = []
  outsider.on('message:status', status => outsiderStatuses.push(status))
  const receipt = (socket, messageIds) => socket.timeout(5000).emitWithAck('message:delivered', { messageIds })
  const read = (chat, messageIds) => recipient.timeout(5000).emitWithAck('message:read', { conversationId: chat, messageIds })

  assert.equal((await receipt(sender, [first])).error.code, 'RECEIPT_ACCESS_DENIED')
  assert.equal((await receipt(outsider, [first])).error.code, 'RECEIPT_ACCESS_DENIED')
  assert.equal((await receipt(recipient, [first, other])).error.code, 'RECEIPT_ACCESS_DENIED')
  assert.equal((await read(otherChat, [first])).error.code, 'RECEIPT_ACCESS_DENIED')
  assert.equal((await receipt(recipient, ['invalid'])).error.code, 'INVALID_MESSAGE_IDS')
  assert.equal((await Message.findById(first)).deliveredAt, null)

  const [delivered, deliveredEvent] = await Promise.all([
    receipt(recipient, [first]),
    socketEvent(sender, 'message:status')
  ])
  const [firstStatus] = delivered.statuses
  assert.equal(delivered.ok, true)
  assert.deepEqual(deliveredEvent, firstStatus)
  assert.equal(firstStatus.messageId, first)
  assert.ok(Number.isFinite(Date.parse(firstStatus.deliveredAt)))
  assert.equal(firstStatus.readAt, null)

  const counts = '/api/conversations/unread-counts'
  await request(server).get(counts).expect(401)
  await maya.agent.get(counts).expect(200, { ok: true, unreadCounts: {} })
  await devon.agent.get(counts).expect(200, { ok: true, unreadCounts: { [otherChat]: 1 } })
  await arjun.agent.get(counts).expect(200, { ok: true, unreadCounts: { [conversationId]: 2 } })

  const otherTab = await connectSocket(t, arjun.cookie)
  const changed = socketEvent(otherTab, 'unread:changed')
  const [readReply, readEvent] = await Promise.all([
    read(conversationId, [first]),
    socketEvent(sender, 'message:status')
  ])
  assert.equal(readReply.ok, true)
  await changed
  otherTab.disconnect()
  await arjun.agent.get(counts).expect(200, { ok: true, unreadCounts: { [conversationId]: 1 } })
  assert.deepEqual(readEvent, readReply.statuses[0])
  assert.equal(readEvent.deliveredAt, firstStatus.deliveredAt)
  assert.ok(Date.parse(readEvent.readAt) >= Date.parse(firstStatus.deliveredAt))
  assert.deepEqual((await receipt(recipient, [first])).statuses, [readEvent])

  const [readFirst] = (await read(conversationId, [second])).statuses
  assert.ok(Number.isFinite(Date.parse(readFirst.readAt)))
  assert.equal(readFirst.deliveredAt, readFirst.readAt)
  assert.deepEqual((await read(conversationId, [second])).statuses, [readFirst])
  await arjun.agent.get(counts).expect(200, { ok: true, unreadCounts: {} })

  const concurrent = await send(conversationId, 'Concurrent confirmations')
  const results = await Promise.all([
    receipt(recipient, [concurrent]),
    read(conversationId, [concurrent])
  ])
  assert.ok(results.every(result => result.ok))
  const [finalStatus] = (await receipt(recipient, [concurrent])).statuses
  assert.ok(Number.isFinite(Date.parse(finalStatus.readAt)))
  assert.ok(Date.parse(finalStatus.readAt) >= Date.parse(finalStatus.deliveredAt))
  assert.deepEqual(outsiderStatuses, [])

  const history = await maya.agent.get(path).expect(200)
  const loaded = new Map(history.body.messages.map(message => [message.id, message]))
  assert.equal(loaded.get(first).readAt, readEvent.readAt)
  assert.equal(loaded.get(second).deliveredAt, readFirst.deliveredAt)
  await arjun.agent.get(path).query({ pendingDelivery: true })
    .expect(200, { ok: true, messages: [], nextCursor: null })

  for (const socket of [sender, recipient, outsider]) socket.disconnect()
  await Promise.all([maya, arjun, devon].map(account => waitForLastSeen(account.user.id)))
})

test('session expiry disconnects a live socket and blocks reuse over HTTP and sockets', async t => {
  const { user } = await register('Maya')
  const token = jwt.sign({ sub: user.id }, jwtSecret, { expiresIn: 2 })
  const cookie = SESSION_COOKIE + '=' + token
  const socket = await connectSocket(t, cookie)
  assert.equal(await socketEvent(socket, 'disconnect'), 'io server disconnect')
  await request(server).get('/api/auth/me').set('Cookie', cookie).expect(401)
  const error = await socketEvent(socket.connect(), 'connect_error')
  assert.equal(error.data.error.code, 'UNAUTHENTICATED')
})

test('untrusted origins cannot log out a user or open a socket', async t => {
  const maya = await register('Maya')
  const otherOrigin = 'https://other.example.invalid'
  const denied = await maya.agent.post('/api/auth/logout').set('Origin', otherOrigin).expect(403)
  assert.equal(denied.body.error.code, 'ORIGIN_DENIED')
  const socket = createSocket(t, maya.cookie, otherOrigin)
  const error = await socketEvent(socket.connect(), 'connect_error')
  assert.match(error.description.message, /Unexpected server response: 400/)
  await maya.agent.get('/api/auth/me').expect(200)
})

test('invalid sends and nonmember sends leave history unchanged', async t => {
  const maya = await register('Maya')
  const arjun = await register('Arjun')
  const devon = await register('Devon')
  const conversationId = await openChat(maya, arjun)
  const sender = await connectSocket(t, maya.cookie)
  const outsider = await connectSocket(t, devon.cookie)
  const payload = { conversationId, clientMessageId: randomUUID(), content: 'Hello' }
  const denied = await outsider.timeout(5000).emitWithAck('message:send', payload)
  assert.equal(denied.error.code, 'CONVERSATION_ACCESS_DENIED')
  for (const [body, code] of [
    [null, 'INVALID_CONVERSATION_ID'],
    [{ ...payload, clientMessageId: [] }, 'INVALID_CLIENT_MESSAGE_ID'],
    [{ ...payload, content: '   ' }, 'EMPTY_MESSAGE'],
    [{ ...payload, content: 'a'.repeat(4001) }, 'MESSAGE_TOO_LONG']
  ]) {
    const reply = await sender.timeout(5000).emitWithAck('message:send', body)
    assert.equal(reply.error.code, code)
  }
  assert.equal(await Message.countDocuments({ conversationId }), 0)
})

test('send limits survive reconnects and a retry returns the same saved message', async t => {
  const maya = await register('Maya')
  const arjun = await register('Arjun')
  const conversationId = await openChat(maya, arjun)
  const payload = { conversationId, clientMessageId: randomUUID(), content: 'Only once' }
  const sender = await connectSocket(t, maya.cookie)
  const recipient = await connectSocket(t, arjun.cookie)
  const delivery = socketEvent(recipient, 'message:new')
  sender.emit('message:send', payload, () => {})
  const message = await delivery
  sender.disconnect()
  const reconnected = await connectSocket(t, maya.cookie)
  const send = () => reconnected.timeout(5000).emitWithAck('message:send', payload)
  for (let i = 1; i < 20; i++) {
    assert.deepEqual((await send()).message, message)
  }
  assert.equal((await send()).error.code, 'MESSAGE_RATE_LIMITED')
  assert.equal(await Message.countDocuments({ conversationId }), 1)
})

test('unexpected database errors keep sensitive details out of responses and logs', async t => {
  const maya = await register('Maya')
  const logs = t.mock.method(console, 'error', () => {})
  t.mock.method(User, 'findOne', () => { throw new Error(maya.credentials.password) })
  const response = await request(server).post('/api/auth/login').set('Origin', origin)
    .send(maya.credentials).expect(500)
  assert.deepEqual(response.body, { ok: false, error: { code: 'INTERNAL_ERROR', message: 'An unexpected error occurred.' } })
  assert.deepEqual(logs.mock.calls.map(call => call.arguments), [['Unexpected API request error.']])
})

test('login throttles repeated failed attempts', async () => {
  const app = createChatServer({ clientOrigin: origin, jwtSecret, nodeEnv: 'test' })
  const login = () => request(app).post('/api/auth/login').set('Origin', origin)
    .send({ email: 'unknown@example.invalid', password: 'wrong' })
  for (let i = 0; i < 10; i++) await login().expect(401)
  const limited = await login().expect(429)
  assert.equal(limited.body.error.code, 'LOGIN_RATE_LIMITED')
})

test('deletion respects ownership, tabs, previews, unread counts and retries', { timeout: 10000 }, async t => {
  const maya = await register('Maya')
  const arjun = await register('Arjun')
  const devon = await register('Devon')
  const conversationId = await openChat(maya, arjun)
  const sender = await connectSocket(t, maya.cookie)
  const recipient = await connectSocket(t, arjun.cookie)
  const secondTab = await connectSocket(t, arjun.cookie)
  const outsider = await connectSocket(t, devon.cookie)
  const path = '/api/conversations/' + conversationId + '/messages'
  const counts = '/api/conversations/unread-counts'
  const send = payload => sender.timeout(3000).emitWithAck('message:send', payload)
  const remove = (socket, messageId, scope) => socket.timeout(3000).emitWithAck('message:delete', { messageId, scope })
  const preview = async account => (await account.agent.get('/api/conversations').expect(200)).body.conversations[0].lastMessage
  const first = { conversationId, clientMessageId: randomUUID(), content: 'First' }
  const second = { conversationId, clientMessageId: randomUUID(), content: 'Second' }
  const a = (await send(first)).message.id
  const b = (await send(second)).message.id
  const senderEvents = []
  sender.on('message:deleted', event => senderEvents.push(event))
  assert.equal((await remove(recipient, b, 'everyone')).error.code, 'DELETE_ACCESS_DENIED')
  assert.equal((await remove(outsider, b, 'me')).error.code, 'DELETE_ACCESS_DENIED')
  assert.equal((await remove(outsider, a, 'everyone')).error.code, 'DELETE_ACCESS_DENIED')
  assert.equal((await remove(sender, a, 'other')).error.code, 'INVALID_DELETION')
  const hidden = socketEvent(secondTab, 'message:deleted')
  assert.equal((await remove(recipient, b, 'me')).ok, true)
  assert.deepEqual(await hidden, { conversationId, messageId: b, scope: 'me' })
  assert.equal((await remove(recipient, b, 'me')).ok, true)
  assert.equal((await preview(arjun)).id, a)
  assert.equal((await preview(maya)).id, b)
  assert.deepEqual(senderEvents, [])
  await arjun.agent.get(counts).expect(200, { ok: true, unreadCounts: { [conversationId]: 1 } })
  const deleted = socketEvent(recipient, 'message:deleted')
  assert.equal((await remove(sender, a, 'everyone')).ok, true)
  const event = await deleted
  assert.equal(event.scope, 'everyone')
  assert.equal((await remove(sender, a, 'everyone')).ok, true)
  const stored = await Message.findById(a)
  assert.equal(stored.content, null)
  assert.equal(stored.deletedAt.toISOString(), event.deletedAt)
  assert.equal((await send(first)).error.code, 'MESSAGE_ID_CONFLICT')
  assert.equal((await preview(arjun)).content, null)
  const history = await arjun.agent.get(path).expect(200)
  assert.deepEqual(history.body.messages.map(message => message.id), [a])
  assert.equal(history.body.messages[0].content, null)
  assert.equal(history.body.messages[0].deletedAt, event.deletedAt)
  await arjun.agent.get(counts).expect(200, { ok: true, unreadCounts: {} })
  await arjun.agent.get(path).query({ pendingDelivery: true }).expect(200, { ok: true, messages: [], nextCursor: null })
  await recipient.timeout(3000).emitWithAck('message:read', { conversationId, messageIds: [a, b] })
  assert.equal(await Message.countDocuments({ conversationId, readAt: { $ne: null } }), 0)
  assert.equal((await remove(sender, b, 'me')).ok, true)
  assert.equal((await send(second)).error.code, 'MESSAGE_ID_CONFLICT')
  assert.equal((await remove(recipient, a, 'me')).ok, true)
  assert.equal(await preview(arjun), null)
})
