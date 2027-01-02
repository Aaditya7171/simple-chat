import { useEffect, useRef, useState } from 'react'
import { useSession } from './context/SessionContext.jsx'
import { SocketProvider } from './context/SocketContext.jsx'
import AuthPage from './pages/AuthPage.jsx'
import ChatPage from './pages/ChatPage.jsx'

function Account() {
  const { user, signOut } = useSession()
  const [signingOut, setSigningOut] = useState(false)
  const [error, setError] = useState('')
  const container = useRef(null)

  useEffect(() => {
    const viewport = window.visualViewport
    if (!viewport) return

    function fitViewport() {
      container.current.style.height = viewport.height + 'px'
    }

    fitViewport()
    viewport.addEventListener('resize', fitViewport)
    return () => viewport.removeEventListener('resize', fitViewport)
  }, [])

  async function handleSignOut() {
    setSigningOut(true)
    setError('')
    try {
      await signOut()
    } catch {
      setError('Could not sign out. Try again.')
    } finally {
      setSigningOut(false)
    }
  }

  return (
    <main ref={container} className="chat-shell relative h-dvh overflow-clip bg-white px-4 py-2 text-black md:px-6 md:py-5">
      <div className="mx-auto flex h-full w-full max-w-6xl flex-col">
        <header className="flex shrink-0 items-center justify-between gap-4 border-b border-black/15 pb-2 md:pb-4">
          <div className="min-w-0">
            <p className="text-sm font-semibold text-blue-700">Simple Chat</p>
            <p className="mt-1 truncate text-sm">{user.name}</p>
          </div>
          <button
            className="min-h-11 shrink-0 rounded-md border border-blue-700 px-4 text-sm font-medium text-blue-700 hover:bg-blue-50 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-blue-700 disabled:opacity-60"
            type="button"
            onClick={handleSignOut}
            disabled={signingOut}
          >
            {signingOut ? 'Signing out' : 'Sign out'}
          </button>
        </header>
        {error && <p className="mt-3 text-sm" role="alert">{error}</p>}
        <ChatPage />
      </div>
    </main>
  )
}

export default function App() {
  const { user, loading } = useSession()
  if (user) {
    return (
      <SocketProvider key={user.id}>
        <Account />
      </SocketProvider>
    )
  }

  return (
    <main className="grid min-h-dvh place-items-center bg-white px-6 py-10 text-black">
      <div className="w-full max-w-sm">
        <p className="mb-3 text-sm font-semibold text-blue-700">Simple Chat</p>
        {loading ? <p role="status">Checking your session</p> : <AuthPage />}
      </div>
    </main>
  )
}
