import { useState } from 'react'
import { requestJson } from './lib/api.js'

export default function App() {
  const [checking, setChecking] = useState(false)
  const [status, setStatus] = useState('')

  async function checkConnection() {
    setChecking(true)
    setStatus('')
    try {
      await requestJson('/api/auth/me')
      setStatus('Backend connected. Session active.')
    } catch (error) {
      if (error.status === 401 && error.code === 'UNAUTHENTICATED') {
        setStatus('Backend connected. No active session.')
      } else {
        setStatus('Could not connect to the backend.')
      }
    } finally {
      setChecking(false)
    }
  }

  return (
    <main className="grid min-h-dvh place-items-center bg-white px-6 py-12 text-center text-black">
      <div>
        <h1 className="text-4xl font-semibold tracking-tight sm:text-5xl">Simple Chat</h1>
        <button
          type="button"
          className="mt-8 min-h-11 rounded-md bg-blue-700 px-5 text-sm font-medium text-white transition-colors hover:bg-blue-800 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-blue-700 disabled:opacity-60"
          onClick={checkConnection}
          disabled={checking}
        >
          {checking ? 'Checking connection' : 'Check connection'}
        </button>
        <p className="mt-4 min-h-6 text-sm" role="status">{status}</p>
      </div>
    </main>
  )
}
