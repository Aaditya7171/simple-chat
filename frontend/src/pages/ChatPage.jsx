import { useEffect, useRef, useState } from 'react'
import MessageHistory from '../components/MessageHistory.jsx'
import { useSession } from '../context/SessionContext.jsx'
import { postJson, requestJson } from '../lib/api.js'
import PeoplePage from './PeoplePage.jsx'

const timestamp = new Intl.DateTimeFormat(undefined, {
  month: 'short',
  day: 'numeric',
  hour: 'numeric',
  minute: '2-digit'
})

const navigationClass = 'min-h-11 text-sm font-medium text-blue-700 underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 disabled:opacity-60'

function otherParticipant(chat, userId) {
  return chat.participants.find(person => person.id !== userId)
}

function mergeChats(current, incoming) {
  const byId = new Map(current.map(chat => [chat.id, chat]))
  for (const chat of incoming) {
    const previous = byId.get(chat.id)
    if (!previous || chat.updatedAt >= previous.updatedAt) {
      byId.set(chat.id, chat)
    }
  }
  return [...byId.values()].sort((a, b) =>
    b.updatedAt.localeCompare(a.updatedAt) || b.id.localeCompare(a.id)
  )
}

function ChatList({ chats, userId, activeId, selectChat, opening }) {
  return (
    <ul className="mt-3 divide-y divide-black/15" role="list">
      {chats.map(chat => (
        <li key={chat.id}>
          <button
            className={'w-full rounded-sm px-3 py-3 text-left text-sm hover:bg-blue-50 focus-visible:outline-2 focus-visible:outline-blue-700 ' + (chat.id === activeId ? 'bg-blue-50' : '')}
            type="button"
            aria-current={chat.id === activeId ? 'true' : undefined}
            onClick={() => selectChat(chat.id)}
            disabled={opening}
          >
            <span className="flex items-baseline justify-between gap-2">
              <span className="min-w-0 truncate font-semibold">{otherParticipant(chat, userId)?.name ?? 'Conversation'}</span>
              <time className="shrink-0 text-xs text-black/70" dateTime={chat.updatedAt}>
                {timestamp.format(new Date(chat.updatedAt))}
              </time>
            </span>
            <span className="mt-1 block truncate text-black/75">{chat.lastMessage?.content ?? 'No messages yet'}</span>
          </button>
        </li>
      ))}
    </ul>
  )
}

export default function ChatPage() {
  const { user, clearSession } = useSession()
  const [chats, setChats] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [view, setView] = useState('chats')
  const [activeId, setActiveId] = useState(null)
  const [opening, setOpening] = useState(false)
  const requests = useRef(null)
  const activeChat = view === 'chat' ? chats.find(chat => chat.id === activeId) : null
  const activePerson = activeChat ? otherParticipant(activeChat, user.id) : null

  useEffect(() => {
    const controller = new AbortController()
    requests.current = controller

    async function loadChats() {
      try {
        const data = await requestJson('/api/conversations', { signal: controller.signal })
        if (!controller.signal.aborted) {
          setChats(current => mergeChats(current, data.conversations))
        }
      } catch (error) {
        if (controller.signal.aborted) return
        if (error.status === 401) {
          clearSession()
        } else {
          setError('Could not load chats. Try refreshing the page.')
        }
      } finally {
        if (!controller.signal.aborted) setLoading(false)
      }
    }

    loadChats()
    return () => controller.abort()
  }, [clearSession])

  function selectChat(id) {
    setActiveId(id)
    setView('chat')
  }

  async function openChat(userId) {
    const signal = requests.current?.signal
    setOpening(true)
    try {
      const data = await postJson('/api/conversations', { userId }, { signal })
      if (signal?.aborted) return
      setChats(current => mergeChats(current, [data.conversation]))
      selectChat(data.conversation.id)
    } catch (error) {
      if (signal?.aborted) return
      if (error.status === 401) clearSession()
      else throw error
    } finally {
      if (!signal?.aborted) setOpening(false)
    }
  }

  return (
    <div className="grid md:min-h-[28rem] md:grid-cols-[18rem_minmax(0,1fr)] lg:grid-cols-[20rem_minmax(0,1fr)]">
      <aside aria-labelledby="chats-title" className={(view === 'chats' ? '' : 'hidden ') + 'min-w-0 pt-6 md:block md:border-r md:border-black/15 md:pr-5'}>
        <div className="flex items-center justify-between gap-3">
          <h2 id="chats-title" className="text-2xl font-semibold tracking-tight">Chats</h2>
          <button
            className={navigationClass}
            type="button"
            onClick={() => setView('people')}
            disabled={opening}
          >
            People
          </button>
        </div>
        {loading && <p className="mt-4 text-sm" role="status">Loading chats</p>}
        {error && <p className="mt-4 text-sm" role="alert">{error}</p>}
        {!loading && !error && chats.length === 0 && <p className="mt-4 text-sm">No conversations yet.</p>}
        {chats.length > 0 && (
          <ChatList chats={chats} userId={user.id} activeId={activeChat?.id} selectChat={selectChat} opening={opening} />
        )}
      </aside>
      <div className={(view === 'chats' ? 'hidden ' : '') + 'min-w-0 md:block md:pl-8'}>
        {view !== 'chats' && (
          <button
            className={'mt-3 md:hidden ' + navigationClass}
            type="button"
            onClick={() => setView('chats')}
            disabled={opening}
          >
            Back to chats
          </button>
        )}
        {view === 'people' && <PeoplePage openChat={openChat} opening={opening} />}
        {activeChat && (
          <section aria-labelledby="chat-title" className="mt-8">
            <div className="border-b border-black/15 pb-4">
              <h1 id="chat-title" className="wrap-break-word text-3xl font-semibold tracking-tight">
                {activePerson?.name ?? 'Conversation'}
              </h1>
              {activePerson && <p className="mt-2 wrap-break-word text-sm">{activePerson.email}</p>}
            </div>
            <MessageHistory key={activeChat.id} conversationId={activeChat.id} userId={user.id} />
          </section>
        )}
        {view === 'chats' && <p className="mt-8 text-sm">Select a chat or open People to start one.</p>}
      </div>
    </div>
  )
}
