import { useEffect, useRef, useState } from 'react'
import Avatar from './components/Avatar.jsx'
import Icon from './components/Icon.jsx'
import LoadingSkeleton from './components/LoadingSkeleton.jsx'
import { useSession } from './context/SessionContext.jsx'
import { SocketProvider } from './context/SocketContext.jsx'
import AuthPage from './pages/AuthPage.jsx'
import ChatPage from './pages/ChatPage.jsx'

function Footer() {
  return (
    <footer className="credits">
      Built by{' '}
      <a href="https://voidaditya.in/" target="_blank" rel="noopener noreferrer">
        Aditya Tomar
      </a>
      {' for '}
      <a href="https://clumpcoder.com/" target="_blank" rel="noopener noreferrer">
        ClumpCoder
      </a>
      {'’s technical assessment.'}
    </footer>
  )
}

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
    <main ref={container} className="chat-shell relative h-dvh overflow-clip bg-white">
      <div className="mx-auto flex h-full max-w-7xl flex-col">
        <header className="flex min-h-16 shrink-0 items-center justify-between gap-3 border-b border-line px-4 md:min-h-19 md:px-7">
          <p className="flex shrink-0 items-center gap-2 text-lg font-bold tracking-tight md:text-xl">
            <img src="/simple-chat-logo.webp" width="36" height="36" alt="" />
            Simple Chat
          </p>
          <div className="flex min-w-0 items-center gap-2 text-sm md:gap-3">
            <Avatar name={user.name} className="size-8 text-xs" />
            <p className="truncate font-medium" title={user.name}>{user.name}</p>
            <span className="hidden h-5 w-px bg-line sm:block" />
            <button
              className="flex min-h-11 min-w-11 shrink-0 items-center justify-center gap-2 rounded-xl font-medium text-muted hover:bg-slate-50 hover:text-ink sm:px-3"
              type="button"
              title="Sign out"
              onClick={handleSignOut}
              disabled={signingOut}
            >
              <Icon name="logout" />
              <span className="max-sm:sr-only">{signingOut ? 'Signing out' : 'Sign out'}</span>
            </button>
          </div>
        </header>
        {error && <p className="px-4 py-2 text-sm" role="alert">{error}</p>}
        <ChatPage />
        <Footer />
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
    <main className="flex min-h-dvh flex-col items-center justify-between px-5">
      <div className="my-auto w-full max-w-sm py-10">
        <img src="/simple-chat-logo.webp" alt="Simple Chat" width="64" height="64" className="mx-auto mb-5" />
        {loading ? <LoadingSkeleton layout="session" label="Checking your session" /> : <AuthPage />}
      </div>
      <Footer />
    </main>
  )
}
