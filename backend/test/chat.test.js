import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { after, before, test } from 'node:test'
import { setTimeout as delay } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'
import { MongoMemoryServer } from 'mongodb-memory-server-core'
import mongoose from 'mongoose'
import { io } from 'socket.io-client'
import request from 'supertest'
import { createChatServer } from '../src/app.js'
import { Conversation } from '../src/models/Conversation.js'
import { Message } from '../src/models/Message.js'
import { User } from '../src/models/User.js'

const origin = 'http://localhost:5173'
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
    jwtSecret: randomUUID(),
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

async function connectSocket(t, cookie) {
  const socket = io('http://127.0.0.1:' + server.address().port, {
    autoConnect: false,
    reconnection: false,
    transports: ['websocket'],
    extraHeaders: { Cookie: cookie, Origin: origin }
  })
  t.after(() => { socket.disconnect() })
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
  const [reasons] = await Promise.all([
    disconnected,
    maya.agent.post('/api/auth/logout').set('Origin', origin).expect(200)
  ])
  assert.deepEqual(reasons, ['io server disconnect', 'io server disconnect'])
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
