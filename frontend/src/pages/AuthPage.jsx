import { useState } from 'react'
import Icon from '../components/Icon.jsx'
import { useSession } from '../context/SessionContext.jsx'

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
      <h1 id="auth-title" className="text-center text-3xl font-bold tracking-tight">
        {registering ? 'Create an account' : 'Sign in to Simple Chat'}
      </h1>
      <form key={registering ? 'register' : 'login'} className="panel-enter mt-8" onSubmit={submit}>
        <fieldset className="space-y-5" disabled={submitting}>
          {registering && (
            <label className="block text-sm font-semibold">
              Name
              <input className="field mt-2" name="name" autoComplete="name" maxLength={100} required />
            </label>
          )}
          <label className="block text-sm font-semibold">
            Email
            <input
              className="field mt-2"
              name="email"
              type="email"
              autoComplete={registering ? 'email' : 'username'}
              maxLength={254}
              required
            />
          </label>
          <label className="block text-sm font-semibold">
            Password
            <input
              className="field mt-2"
              name="password"
              type="password"
              autoComplete={registering ? 'new-password' : 'current-password'}
              required
            />
          </label>
          {error && <p role="alert" className="text-sm">{error}</p>}
          <button
            className="primary-button min-h-12 w-full text-base"
            type="submit"
          >
            {submitting ? pendingLabel : submitLabel}
            {!submitting && <Icon name="next" className="forward-icon" />}
          </button>
        </fieldset>
      </form>
      <p className="mt-4 text-center text-sm text-muted">
        {registering ? 'Already have an account? ' : 'New to Simple Chat? '}
        <button
          className="text-button"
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
