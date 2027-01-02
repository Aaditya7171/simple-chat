import { createServer } from 'node:http'
import cookieParser from 'cookie-parser'
import express from 'express'
import { Server } from 'socket.io'
import { apiErrors, apiNotFound, checkOrigin } from './middleware/api.js'
import { createAuthRouter } from './routes/auth.js'
import { createConversationsRouter } from './routes/conversations.js'
import { createUsersRouter } from './routes/users.js'
import { registerChatSockets } from './socket/chat.js'
import { fileURLToPath } from 'node:url'

export function createChatServer(config) {
  const app = express()
  const server = createServer(app)
  const io = new Server(server, {
    maxHttpBufferSize: 64 * 1024,
    allowRequest(req, done) {
      const { origin, upgrade } = req.headers
      const allowed = origin === config.clientOrigin || (origin === undefined && upgrade === undefined)
      done(null, allowed)
    }
  })

  io.engine.use(cookieParser())
  const { disconnectSession, isUserOnline } = registerChatSockets(io, config.jwtSecret)

  app.disable('x-powered-by')
  app.get('/health', (_req, res) => {
    res.status(200).json({ ok: true })
  })
  app.use('/api', checkOrigin(config.clientOrigin), express.json(), cookieParser())
  app.use('/api/auth', createAuthRouter(config, disconnectSession))
  app.use('/api/users', createUsersRouter(config.jwtSecret, isUserOnline))
  app.use('/api/conversations', createConversationsRouter(config.jwtSecret))
  app.use('/api', apiNotFound)
  app.use('/api', apiErrors)

  if (config.nodeEnv === 'production') {
    app.set('trust proxy', 1)
    const dist = fileURLToPath(new URL('../../frontend/dist/', import.meta.url))
    app.use(express.static(dist))
  }

  return server
}
