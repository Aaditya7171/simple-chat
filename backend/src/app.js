import { createServer } from 'node:http'
import cookieParser from 'cookie-parser'
import express from 'express'
import { Server } from 'socket.io'
import { apiErrors, apiNotFound, checkOrigin } from './middleware/api.js'
import { createAuthRouter } from './routes/auth.js'
import { createConversationsRouter } from './routes/conversations.js'
import { createUsersRouter } from './routes/users.js'

export function createChatServer(config) {
  const app = express()
  app.disable('x-powered-by')
  app.use('/api', checkOrigin(config.clientOrigin), express.json(), cookieParser())
  app.use('/api/auth', createAuthRouter(config))
  app.use('/api/users', createUsersRouter(config.jwtSecret))
  app.use('/api/conversations', createConversationsRouter(config.jwtSecret))

  app.use('/api', apiNotFound)
  app.use('/api', apiErrors)

  const server = createServer(app)
  const io = new Server(server, {
    allowRequest(req, done) {
      const { origin, upgrade } = req.headers
      const allowed = origin === config.clientOrigin || (origin === undefined && upgrade === undefined)
      done(null, allowed)
    }
  })

  io.use((_socket, next) => next(new Error('Authentication unavailable')))

  return server
}
