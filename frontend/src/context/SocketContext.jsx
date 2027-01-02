import { createContext, useContext, useEffect, useState } from 'react'
import { io } from 'socket.io-client'
import { useSession } from './SessionContext.jsx'

const SocketContext = createContext(null)

export function SocketProvider({ children }) {
  const { clearSession } = useSession()
  const [socket] = useState(() => io({ autoConnect: false, forceNew: true }))
  const [connected, setConnected] = useState(false)

  useEffect(() => {
    function handleConnect() {
      setConnected(true)
    }

    function handleDisconnect(reason) {
      setConnected(false)
      if (reason === 'io server disconnect') clearSession()
    }

    function handleConnectError(error) {
      setConnected(false)
      if (error.data?.error?.code === 'UNAUTHENTICATED') clearSession()
    }

    socket.on('connect', handleConnect)
    socket.on('disconnect', handleDisconnect)
    socket.on('connect_error', handleConnectError)
    socket.connect()

    return () => {
      socket.off('connect', handleConnect)
      socket.off('disconnect', handleDisconnect)
      socket.off('connect_error', handleConnectError)
      socket.disconnect()
    }
  }, [socket, clearSession])

  return (
    <SocketContext.Provider value={{ socket, connected }}>
      {children}
    </SocketContext.Provider>
  )
}

export function useSocket() {
  return useContext(SocketContext)
}
