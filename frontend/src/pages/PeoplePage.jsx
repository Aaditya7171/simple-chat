import { useEffect, useState } from 'react'
import { useSession } from '../context/SessionContext.jsx'
import { requestJson } from '../lib/api.js'

function Profile({ userId, goBack, openChat, opening }) {
  const { clearSession } = useSession()
  const [profile, setProfile] = useState(null)
  const [error, setError] = useState('')
  const [openError, setOpenError] = useState('')

  useEffect(() => {
    const controller = new AbortController()

    async function loadProfile() {
      try {
        const data = await requestJson('/api/users/' + encodeURIComponent(userId), { signal: controller.signal })
        if (!controller.signal.aborted) setProfile(data.user)
      } catch (error) {
        if (controller.signal.aborted) return
        if (error.status === 401) {
          clearSession()
        } else {
          setError(error.code ? error.message : 'Could not load this profile.')
        }
      }
    }

    loadProfile()
    return () => controller.abort()
  }, [userId, clearSession])

  async function handleOpenChat() {
    setOpenError('')
    try {
      await openChat(userId)
    } catch (error) {
      setOpenError(error.code ? error.message : 'Could not open this chat. Try again.')
    }
  }

  return (
    <section className="mt-6" aria-labelledby="profile-title">
      <button
        className="min-h-11 text-sm font-medium text-blue-700 underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700"
        type="button"
        onClick={goBack}
        disabled={opening}
      >
        Back to people
      </button>
      <h1 id="profile-title" className="mt-4 wrap-break-word text-3xl font-semibold tracking-tight">
        {profile ? profile.name : 'Profile'}
      </h1>
      {error && <p className="mt-4 text-sm" role="alert">{error}</p>}
      {!profile && !error && <p className="mt-4 text-sm" role="status">Loading profile</p>}
      {profile && (
        <div className="mt-3 space-y-2 text-sm">
          <p className="wrap-break-word">{profile.email}</p>
          <p className={profile.online ? 'font-medium text-blue-700' : ''}>
            {profile.online ? 'Online' : 'Offline'}
          </p>
          <button
            className="mt-4 min-h-11 rounded-md bg-blue-700 px-4 font-medium text-white hover:bg-blue-800 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-blue-700 disabled:opacity-60"
            type="button"
            onClick={handleOpenChat}
            disabled={opening}
          >
            {opening ? 'Opening chat' : 'Open chat'}
          </button>
          {openError && <p role="alert">{openError}</p>}
        </div>
      )}
    </section>
  )
}

export default function PeoplePage({ openChat, opening }) {
  const { clearSession } = useSession()
  const [search, setSearch] = useState('')
  const [people, setPeople] = useState(null)
  const [error, setError] = useState('')
  const [selectedUserId, setSelectedUserId] = useState(null)

  useEffect(() => {
    const controller = new AbortController()
    const term = search.trim()
    const query = term ? '?search=' + encodeURIComponent(term) : ''

    async function loadPeople() {
      try {
        const data = await requestJson('/api/users' + query, { signal: controller.signal })
        if (!controller.signal.aborted) setPeople(data.users)
      } catch (error) {
        if (controller.signal.aborted) return
        if (error.status === 401) {
          clearSession()
        } else {
          setError(error.code ? error.message : 'Could not load people. Try refreshing the page.')
        }
      }
    }

    const timer = setTimeout(loadPeople, term ? 200 : 0)
    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [search, clearSession])

  function changeSearch(event) {
    setSearch(event.target.value)
    setPeople(null)
    setError('')
  }

  if (selectedUserId) {
    return (
      <Profile
        userId={selectedUserId}
        goBack={() => setSelectedUserId(null)}
        openChat={openChat}
        opening={opening}
      />
    )
  }

  return (
    <section className="mt-8" aria-labelledby="people-title">
      <h1 id="people-title" className="text-3xl font-semibold tracking-tight">People</h1>
      <label htmlFor="people-search" className="sr-only">Search by name or email</label>
      <input
        id="people-search"
        className="mt-5 min-h-11 w-full rounded-md border border-black/25 px-3 text-base focus-visible:outline-2 focus-visible:outline-blue-700"
        type="search"
        placeholder="Search by name or email"
        maxLength={254}
        value={search}
        onChange={changeSearch}
      />
      {error && <p className="mt-5 text-sm" role="alert">{error}</p>}
      {!people && !error && <p className="mt-5 text-sm" role="status">Loading people</p>}
      {people?.length === 0 && (
        <p className="mt-5 text-sm" role="status">
          {search.trim() ? 'No people match your search.' : 'No other accounts yet.'}
        </p>
      )}
      {people?.length > 0 && (
        <ul className="mt-4 divide-y divide-black/15 border-b border-black/15" role="list">
          {people.map(person => (
            <li key={person.id}>
              <button
                className="w-full rounded-sm px-2 py-3 text-left hover:bg-blue-50 focus-visible:outline-2 focus-visible:outline-blue-700"
                type="button"
                onClick={() => setSelectedUserId(person.id)}
              >
                <span className="block wrap-break-word font-medium">{person.name}</span>
                <span className="mt-1 block wrap-break-word text-sm">{person.email}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
