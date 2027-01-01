import { useState } from 'react'
import { useSession } from '../context/SessionContext.jsx'

const inputClass = 'mt-2 min-h-11 w-full rounded-md border border-black/25 bg-white px-3 text-base focus-visible:outline-2 focus-visible:outline-blue-700'

export default function AuthPage() {
  const { authenticate, restoreError } = useSession()
  const [registering, setRegistering] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [formError, setFormError] = useState('')
  const error = formError || restoreError
  const submitLabel = registering ? 'Create account' : 'Sign in'
  const pendingLabel = registering ? 'Creating account' : 'Signing in'

  async function submit(event) {
    event.preventDefault()
    const credentials = Object.fromEntries(new FormData(event.currentTarget))

    setSubmitting(true)
    setFormError('')
    try {
      await authenticate(registering ? 'register' : 'login', credentials)
    } catch (error) {
      setFormError(error.status ? error.message : 'Could not reach the backend. Try again.')
    } finally {
      setSubmitting(false)
    }
  }

  function switchMode() {
    setFormError('')
    setRegistering(!registering)
  }

  return (
    <section aria-labelledby="auth-title">
      <h1 id="auth-title" className="text-3xl font-semibold tracking-tight sm:text-4xl">
        {registering ? 'Create an account' : 'Sign in'}
      </h1>
      <form key={registering ? 'register' : 'login'} className="mt-8" onSubmit={submit}>
        <fieldset className="space-y-4" disabled={submitting}>
          {registering && (
            <label className="block text-sm font-medium">
              Name
              <input className={inputClass} name="name" autoComplete="name" maxLength={100} required />
            </label>
          )}
          <label className="block text-sm font-medium">
            Email
            <input
              className={inputClass}
              name="email"
              type="email"
              autoComplete={registering ? 'email' : 'username'}
              maxLength={254}
              required
            />
          </label>
          <label className="block text-sm font-medium">
            Password
            <input
              className={inputClass}
              name="password"
              type="password"
              autoComplete={registering ? 'new-password' : 'current-password'}
              required
            />
          </label>
          {error && <p role="alert" className="text-sm">{error}</p>}
          <button
            className="min-h-11 w-full rounded-md bg-blue-700 px-4 text-sm font-medium text-white hover:bg-blue-800 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-blue-700 disabled:opacity-60"
            type="submit"
          >
            {submitting ? pendingLabel : submitLabel}
          </button>
        </fieldset>
      </form>
      <p className="mt-5 text-sm">
        {registering ? 'Already have an account? ' : 'New to Simple Chat? '}
        <button
          className="min-h-8 font-medium text-blue-700 underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700"
          type="button"
          disabled={submitting}
          onClick={switchMode}
        >
          {registering ? 'Sign in' : 'Create an account'}
        </button>
      </p>
    </section>
  )
}
