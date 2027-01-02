import { useEffect, useState } from 'react'
import Avatar from '../components/Avatar.jsx'
import Icon from '../components/Icon.jsx'
import LoadingSkeleton from '../components/LoadingSkeleton.jsx'
import PresenceStatus from '../components/PresenceStatus.jsx'
import { useSession } from '../context/SessionContext.jsx'
import { useUserProfile } from '../hooks/useUserProfile.js'
import { requestJson } from '../lib/api.js'

function Profile({ userId, goBack, openChat, opening }) {
  const { profile, online, error } = useUserProfile(userId)
  const [openError, setOpenError] = useState('')

  async function handleOpenChat() {
    setOpenError('')
    try {
      await openChat(userId)
    } catch (error) {
      setOpenError(error.code ? error.message : 'Could not open this chat. Try again.')
    }
  }

  return (
    <section className="panel-enter mx-auto w-full max-w-xl px-4 py-3 text-center md:py-6" aria-labelledby="profile-title">
      <button
        className="text-button flex w-fit"
        type="button"
        onClick={goBack}
        disabled={opening}
      >
        <Icon name="back" /> Back to people
      </button>
      {profile && <Avatar name={profile.name} className="mt-10 size-20 text-2xl" />}
      <h1 id="profile-title" className="mt-4 wrap-anywhere text-2xl font-bold tracking-tight">
        {profile ? profile.name : 'Profile'}
      </h1>
      {error && <p className="mt-4 text-sm" role="alert">{error}</p>}
      {!profile && !error && <LoadingSkeleton layout="profile" label="Loading profile" />}
      {profile && (
        <div className="mt-1 space-y-2 text-sm text-muted">
          <p className="wrap-anywhere">{profile.email}</p>
          <p><PresenceStatus online={online} /></p>
          <button
            className="primary-button mt-5"
            type="button"
            onClick={handleOpenChat}
            disabled={opening}
          >
            <Icon name="chat" />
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
    <section className="panel-enter mx-auto w-full max-w-2xl px-4 pb-5 md:px-8 md:pt-7" aria-labelledby="people-title">
      <h1 id="people-title" className="text-2xl font-bold tracking-tight">People</h1>
      <label className="relative mt-5 block">
        <Icon name="search" size={20} className="absolute top-3.5 left-3.5 text-muted" />
        <input
          aria-label="Search by name or email"
          className="field pl-11"
          type="search"
          placeholder="Search by name or email"
          maxLength={254}
          value={search}
          onChange={changeSearch}
        />
      </label>
      {error && <p className="mt-5 text-sm" role="alert">{error}</p>}
      {!people && !error && <LoadingSkeleton label="Loading people" />}
      {people?.length === 0 && (
        <p className="mt-5 text-sm" role="status">
          {search.trim() ? 'No people match your search.' : 'No other accounts yet.'}
        </p>
      )}
      {people?.length > 0 && (
        <ul className="mt-4 divide-y divide-line" role="list">
          {people.map(person => (
            <li key={person.id}>
              <button
                className="flex w-full items-center gap-3 rounded-xl px-3 py-3.5 text-left hover:bg-blue-50"
                type="button"
                onClick={() => setSelectedUserId(person.id)}
              >
                <Avatar name={person.name} />
                <span className="min-w-0 flex-1 wrap-anywhere">
                  <span className="block font-semibold">{person.name}</span>
                  <span className="block text-sm text-muted">{person.email}</span>
                </span>
                <Icon name="chevron" className="forward-icon shrink-0 text-muted" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
