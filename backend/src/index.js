import { once } from 'node:events'
import mongoose from 'mongoose'
import { createChatServer } from './app.js'
import { readConfig } from './config.js'
import { Conversation } from './models/Conversation.js'
import { Message } from './models/Message.js'
import { User } from './models/User.js'

async function start() {
  let config
  try {
    config = readConfig(process.env)
  } catch (error) {
    console.error(error.message)
    process.exitCode = 1
    return
  }

  try {
    await mongoose.connect(config.mongoUri, { serverSelectionTimeoutMS: 5000 })
    await Promise.all([User.init(), Conversation.init(), Message.init()])
  } catch (error) {
    if (error.syscall === 'querySrv' || error.syscall === 'queryTxt') {
      console.error('MongoDB DNS lookup failed. Check the DNS server used by Node and the host in MONGODB_URI.')
    } else {
      console.error(`MongoDB setup failed (${error.name}). Check MONGODB_URI and database access.`)
    }
    process.exitCode = 1
    await mongoose.disconnect()
    return
  }

  const server = createChatServer(config)
  try {
    server.listen(config.port)
    await once(server, 'listening')
    console.log(`MongoDB connected. Backend listening on port ${config.port}.`)
  } catch (error) {
    console.error(`Could not listen on port ${config.port} (${error.code ?? 'unknown error'}).`)
    await mongoose.disconnect()
    process.exitCode = 1
  }
}

await start()
