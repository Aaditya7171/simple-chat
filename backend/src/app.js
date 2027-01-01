import { createServer } from 'node:http'
import cookieParser from 'cookie-parser'
import express from 'express'
import { Server } from 'socket.io'
import { apiErrors, apiNotFound, checkOrigin } from './middleware/api.js'

export function createChatServer({ clientOrigin }) {
  const app = express()
  app.disable('x-powered-by')
  app.use('/api', checkOrigin(clientOrigin), express.json(), cookieParser())

  app.use('/api', apiNotFound)
  app.use('/api', apiErrors)

  const server = createServer(app)
  const io = new Server(server, {
    allowRequest(req, done) {
      const { origin, upgrade } = req.headers
      const allowed = origin === clientOrigin || (origin === undefined && upgrade === undefined)
      done(null, allowed)
    }
  })

  io.use((_socket, next) => next(new Error('Authentication unavailable')))

  return server
}