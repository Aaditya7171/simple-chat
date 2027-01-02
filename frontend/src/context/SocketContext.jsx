import { createContext, useContext, useEffect, useState } from 'react'
import { io } from 'socket.io-client'
import { useSession } from './SessionContext.jsx'

const SocketContext = createContext(null)

export function SocketProvider({ children }) {
  const { clearSession } = useSession()
  const [socket] = useState(() => io({ autoConnect: false, forceNew: true }))
  const [connected, setConnected] = useState(false)
  const [connectionVersion, setConnectionVersion] = useState(0)
  const [onlineByUser, setOnlineByUser] = useState({})

  useEffect(() => {
    function handleConnect() {
      setConnected(true)
      setConnectionVersion(current => current + 1)
    }

    function handleDisconnect(reason) {
      setConnected(false)
      setOnlineByUser({})
      if (reason === 'io server disconnect') clearSession()
    }

    function handleConnectError(error) {
      setConnected(false)
      if (error.data?.error?.code === 'UNAUTHENTICATED') clearSession()
    }

    function handleOnline({ userId }) {
      setOnlineByUser(current => ({ ...current, [userId]: true }))
    }

    function handleOffline({ userId }) {
      setOnlineByUser(current => ({ ...current, [userId]: false }))
    }

    socket.on('connect', handleConnect)
    socket.on('disconnect', handleDisconnect)
    socket.on('connect_error', handleConnectError)
    socket.on('user:online', handleOnline)
    socket.on('user:offline', handleOffline)
    socket.connect()

    return () => {
      socket.off('connect', handleConnect)
      socket.off('disconnect', handleDisconnect)
      socket.off('connect_error', handleConnectError)
      socket.off('user:online', handleOnline)
      socket.off('user:offline', handleOffline)
      socket.disconnect()
    }
  }, [socket, clearSession])

  return (
    <SocketContext.Provider value={{ socket, connected, connectionVersion, onlineByUser }}>
      {children}
    </SocketContext.Provider>
  )
}

export function useSocket() {
  return useContext(SocketContext)
}
