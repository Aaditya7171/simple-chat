import { User } from '../models/User.js'

export function userRoom(userId) {
  return 'user:' + userId
}

export function createPresence(io) {
  function socketCount(userId) {
    return io.sockets.adapter.rooms.get(userRoom(userId))?.size ?? 0
  }

  function isUserOnline(userId) {
    return socketCount(userId) > 0
  }

  function track(socket, userId) {
    socket.join(userRoom(userId))
    if (socketCount(userId) === 1) {
      socket.broadcast.emit('user:online', { userId })
    }

    socket.once('disconnect', async () => {
      if (isUserOnline(userId)) return

      const lastSeen = new Date()
      io.emit('user:offline', { userId, lastSeen })
      try {
        await User.updateOne({ _id: userId }, { $max: { lastSeen } })
      } catch {
        console.error('Could not save the last seen time.')
      }
    })
  }

  return { isUserOnline, track }
}
