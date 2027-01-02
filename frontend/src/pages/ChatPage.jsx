import { useCallback, useEffect, useRef, useState } from 'react'
import MessageComposer from '../components/MessageComposer.jsx'
import MessageHistory from '../components/MessageHistory.jsx'
import PresenceStatus from '../components/PresenceStatus.jsx'
import { useSession } from '../context/SessionContext.jsx'
import { useSocket } from '../context/SocketContext.jsx'
import { useReceipts } from '../hooks/useReceipts.js'
import { useUnreadCounts } from '../hooks/useUnreadCounts.js'
import { useUserProfile } from '../hooks/useUserProfile.js'
import { postJson, requestJson } from '../lib/api.js'
import { historyPath, mergeMessages, messageText, visibleMessage } from '../lib/messages.js'
import PeoplePage from './PeoplePage.jsx'

const timestamp = new Intl.DateTimeFormat(undefined, {
  month: 'short',
  day: 'numeric',
  hour: 'numeric',
  minute: '2-digit'
})

const navigationClass = 'min-h-11 text-sm font-medium text-blue-700 underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 disabled:opacity-60'
const emptyMessages = []

function otherParticipant(chat, userId) {
  return chat.participants.find(person => person.id !== userId)
}

function mergeChats(current, incoming, fromServer = false) {
  const byId = new Map(current.map(chat => [chat.id, chat]))
  for (const chat of incoming) {
    const previous = byId.get(chat.id)
    if (previous && chat.updatedAt < previous.updatedAt) continue
    if (!fromServer && chat.updatedAt === previous?.updatedAt &&
        (chat.lastMessage?.id ?? '') < (previous.lastMessage?.id ?? '')) continue
    byId.set(chat.id, chat)
  }
  return [...byId.values()].sort((a, b) =>
    b.updatedAt.localeCompare(a.updatedAt) || b.id.localeCompare(a.id)
  )
}

function ChatList({ chats, userId, activeId, selectChat, opening, deletions }) {
  const counts = useUnreadCounts()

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
              <time className="shrink-0 text-xs text-black/70" dateTime={chat.lastMessage?.createdAt ?? chat.createdAt}>
                {timestamp.format(new Date(chat.lastMessage?.createdAt ?? chat.createdAt))}
              </time>
            </span>
            <span className="mt-1 flex items-center justify-between gap-2">
              <span className="truncate text-black/75">{messageText(visibleMessage(chat.lastMessage, deletions), userId)}</span>
              {counts[chat.id] > 0 && (
                <span className="min-w-5 shrink-0 rounded-full bg-blue-700 px-1.5 text-center text-xs font-semibold leading-5 text-white">
                  {counts[chat.id]}<span className="sr-only"> unread</span>
                </span>
              )}
            </span>
          </button>
        </li>
      ))}
    </ul>
  )
}

function ChatHeader({ person }) {
  const { online } = useUserProfile(person?.id)

  return (
    <div className="chat-header shrink-0 border-b border-black/15 pb-2 md:pb-4">
      <h1 id="chat-title" className="truncate text-xl font-semibold tracking-tight md:text-3xl">
        {person?.name ?? 'Conversation'}
      </h1>
      {person && (
        <div className="flex items-center gap-3 text-sm md:mt-2">
          <p className="truncate">{person.email}</p>
          <PresenceStatus online={online} />
        </div>
      )}
    </div>
  )
}

export default function ChatPage() {
  const { user, clearSession } = useSession()
  const { socket, connected, connectionVersion } = useSocket()
  const { statuses, confirmDelivered, confirmRead } = useReceipts(user.id)
  const [chats, setChats] = useState([])
  const [liveMessages, setLiveMessages] = useState({})
  const [deletions, setDeletions] = useState({})
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [view, setView] = useState('chats')
  const [activeId, setActiveId] = useState(null)
  const [opening, setOpening] = useState(false)
  const requests = useRef(null)
  const chatRequest = useRef(0)
  const activeChat = view === 'chat' ? chats.find(chat => chat.id === activeId) : null
  const activePerson = activeChat ? otherParticipant(activeChat, user.id) : null

  const loadChats = useCallback(async (signal) => {
    if (!signal || signal.aborted) return
    const request = ++chatRequest.current
    try {
      const data = await requestJson('/api/conversations', { signal })
      if (signal.aborted) return
      if (request !== chatRequest.current) return data.conversations
      setChats(current => mergeChats(current, data.conversations, true))
      setError('')
      return data.conversations
    } catch (error) {
      if (signal.aborted) return
      if (error.status === 401) clearSession()
      else setError('Could not load chats. Try refreshing the page.')
    } finally {
      if (!signal.aborted) setLoading(false)
    }
  }, [clearSession])

  useEffect(() => {
    const controller = new AbortController()
    requests.current = controller
    loadChats(controller.signal)
    return () => controller.abort()
  }, [loadChats])

  useEffect(() => {
    function onDelete(event) {
      setDeletions(current => {
        if (current[event.messageId]?.scope === 'me') return current
        return { ...current, [event.messageId]: event }
      })
      loadChats(requests.current?.signal)
    }

    function onConnect() {
      setLiveMessages(current => Object.fromEntries(
        Object.entries(current).map(([id, messages]) => [id, messages.filter(message => message.sendState)])
      ))
    }

    socket.on('message:deleted', onDelete)
    socket.on('connect', onConnect)
    return () => {
      socket.off('message:deleted', onDelete)
      socket.off('connect', onConnect)
    }
  }, [socket, loadChats])

  useEffect(() => {
    if (!connected) return
    const controller = new AbortController()
    const { signal } = controller

    async function recoverDeliveries() {
      const conversations = await loadChats(signal)
      if (!conversations || signal.aborted) return

      try {
        for (const chat of conversations) {
          let before
          do {
            const page = await requestJson(historyPath(chat.id, { before, pendingDelivery: true }), { signal })
            if (signal.aborted) return
            await confirmDelivered(page.messages)
            before = page.nextCursor
          } while (before && !signal.aborted)
          if (signal.aborted) return
        }
      } catch (error) {
        if (signal.aborted) return
        if (error.status === 401) clearSession()
        else setError('Could not catch up on some messages.')
      }
    }

    recoverDeliveries()
    return () => controller.abort()
  }, [connected, connectionVersion, loadChats, confirmDelivered, clearSession])

  const rememberMessage = useCallback((message) => {
    const { conversationId } = message
    setLiveMessages(current => ({
      ...current,
      [conversationId]: mergeMessages(current[conversationId] ?? emptyMessages, [message])
    }))
    if (message.sendState) return

    setChats(current => {
      const chat = current.find(chat => chat.id === conversationId)
      if (!chat) return current
      return mergeChats(current, [{ ...chat, lastMessage: message, updatedAt: message.createdAt }])
    })
  }, [])

  useEffect(() => {
    function receiveMessage(message) {
      rememberMessage(message)
      confirmDelivered([message])
      if (!chats.some(chat => chat.id === message.conversationId)) {
        loadChats(requests.current?.signal)
      }
    }

    socket.on('message:new', receiveMessage)
    return () => socket.off('message:new', receiveMessage)
  }, [socket, chats, loadChats, rememberMessage, confirmDelivered])

  function sendMessage({ conversationId, content, clientMessageId = crypto.randomUUID(), createdAt = new Date().toISOString() }) {
    const signal = requests.current?.signal
    if (!socket.connected || signal?.aborted) return false
    const payload = { conversationId, clientMessageId, content }
    const pending = {
      ...payload,
      id: clientMessageId,
      senderId: user.id,
      createdAt,
      sendState: 'Pending'
    }
    rememberMessage(pending)
    socket.timeout(5000).emit('message:send', payload, (error, reply) => {
      if (signal?.aborted) return
      if (error) {
        rememberMessage({ ...pending, sendState: 'Unconfirmed' })
      } else if (reply?.ok) {
        rememberMessage(reply.message)
      } else if (reply?.error?.code === 'UNAUTHENTICATED') {
        clearSession()
      } else {
        rememberMessage({ ...pending, sendState: reply?.error?.message ?? 'Could not send.' })
      }
    })
    return true
  }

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
    <div className="grid min-h-0 flex-1 grid-rows-1 md:grid-cols-[18rem_minmax(0,1fr)] lg:grid-cols-[20rem_minmax(0,1fr)]">
      <aside aria-labelledby="chats-title" className={(view === 'chats' ? '' : 'hidden ') + 'relative min-h-0 min-w-0 overflow-y-auto overscroll-y-contain pt-6 md:block md:border-r md:border-black/15 md:pr-5'}>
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
          <ChatList chats={chats} userId={user.id} activeId={activeChat?.id} selectChat={selectChat} opening={opening} deletions={deletions} />
        )}
      </aside>
      <div className={(view === 'chats' ? 'hidden ' : 'flex ') + 'relative min-h-0 min-w-0 flex-col overflow-y-auto overscroll-y-contain md:flex md:pl-8'}>
        {view !== 'chats' && (
          <button
            className={'shrink-0 self-start md:hidden ' + navigationClass}
            type="button"
            onClick={() => setView('chats')}
            disabled={opening}
          >
            Back to chats
          </button>
        )}
        {view === 'people' && <PeoplePage openChat={openChat} opening={opening} />}
        {activeChat && (
          <section aria-labelledby="chat-title" className="chat-panel flex min-h-44 flex-1 flex-col md:mt-4">
            <ChatHeader person={activePerson} />
            <div key={activeChat.id} className="flex min-h-0 flex-1 flex-col">
              <MessageHistory
                conversationId={activeChat.id}
                userId={user.id}
                liveMessages={liveMessages[activeChat.id] ?? emptyMessages}
                deletions={deletions}
                statuses={statuses}
                confirmDelivered={confirmDelivered}
                confirmRead={confirmRead}
                onRetry={sendMessage}
              />
              <MessageComposer
                conversationId={activeChat.id}
                peerId={activePerson?.id}
                onSend={content => sendMessage({ conversationId: activeChat.id, content })}
              />
            </div>
          </section>
        )}
        {view === 'chats' && <p className="mt-8 text-sm">Select a chat or open People to start one.</p>}
      </div>
    </div>
  )
}
