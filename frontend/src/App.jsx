import { useState } from 'react'
import { useSession } from './context/SessionContext.jsx'
import AuthPage from './pages/AuthPage.jsx'

function Account() {
  const { user, signOut } = useSession()
  const [signingOut, setSigningOut] = useState(false)
  const [error, setError] = useState('')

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
    <section aria-labelledby="account-title">
      <h1 id="account-title" className="break-words text-3xl font-semibold tracking-tight sm:text-4xl">
        {user.name}
      </h1>
      <p className="mt-2 break-words text-sm">{user.email}</p>
      <button
        className="mt-8 min-h-11 rounded-md border border-blue-700 px-4 text-sm font-medium text-blue-700 hover:bg-blue-50 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-blue-700 disabled:opacity-60"
        type="button"
        onClick={handleSignOut}
        disabled={signingOut}
      >
        {signingOut ? 'Signing out' : 'Sign out'}
      </button>
      {error && <p className="mt-3 text-sm" role="alert">{error}</p>}
    </section>
  )
}

export default function App() {
  const { user, loading } = useSession()

  return (
    <main className="grid min-h-dvh place-items-center bg-white px-6 py-10 text-black">
      <div className="w-full max-w-sm">
        <p className="mb-3 text-sm font-semibold text-blue-700">Simple Chat</p>
        {loading ? <p role="status">Checking your session</p> : user ? <Account /> : <AuthPage />}
      </div>
    </main>
  )
}
