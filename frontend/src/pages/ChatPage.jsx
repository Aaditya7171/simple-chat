import { useCallback, useEffect, useRef, useState } from 'react'
import Avatar from '../components/Avatar.jsx'
import Icon from '../components/Icon.jsx'
import LoadingSkeleton from '../components/LoadingSkeleton.jsx'
import MessageTime from '../components/MessageTime.jsx'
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
    <ul className="relative min-h-0 flex-1 space-y-1 overflow-y-auto overscroll-y-contain px-3 pb-3" role="list">
      {chats.map(chat => {
        const name = otherParticipant(chat, userId)?.name ?? 'Conversation'
        const preview = visibleMessage(chat.lastMessage, deletions)
        const unread = counts[chat.id] > 0

        return (
          <li key={chat.id}>
            <button
              className="flex w-full items-center gap-3 rounded-2xl px-3 py-3.5 text-left text-sm hover:bg-slate-50 aria-current:bg-blue-50"
              type="button"
              aria-current={chat.id === activeId ? 'true' : undefined}
              onClick={() => selectChat(chat.id)}
              disabled={opening}
            >
              <Avatar name={name} />
              <span className="min-w-0 flex-1">
                <span className="flex items-baseline justify-between gap-2">
                  <span className="truncate text-[15px] font-semibold">{name}</span>
                  <span className={unread ? 'font-medium text-accent' : 'text-muted'}>
                    <MessageTime value={chat.lastMessage?.createdAt ?? chat.createdAt} compact />
                  </span>
                </span>
                <span className="mt-1 flex items-center justify-between gap-2">
                  <span className={'truncate ' + (unread ? 'font-medium' : 'text-muted')}>
                    {preview?.senderId === userId && !preview.deletedAt && 'You: '}
                    {messageText(preview, userId)}
                  </span>
                  {unread && (
                    <span className="min-w-5 shrink-0 rounded-full bg-accent px-1.5 text-center text-xs font-semibold leading-5 text-white">
                      {counts[chat.id]}<span className="sr-only"> unread</span>
                    </span>
                  )}
                </span>
              </span>
            </button>
          </li>
        )
      })}
    </ul>
  )
}

function ChatHeader({ person, onBack }) {
  const { online } = useUserProfile(person?.id)

  return (
    <div className="chat-header flex min-h-17 shrink-0 items-center gap-2 border-b border-line pr-4 md:min-h-21 md:gap-3 md:px-7">
      <button type="button" aria-label="Back to chats" className="grid size-11 shrink-0 place-items-center rounded-xl text-accent hover:bg-blue-50 md:hidden" onClick={onBack}>
        <Icon name="back" size={22} />
      </button>
      {person && <Avatar name={person.name} className="size-10 text-sm md:size-11" />}
      <div className="min-w-0 flex-1">
        <h1 id="chat-title" className="truncate font-semibold tracking-tight md:text-lg">
          {person?.name ?? 'Conversation'}
        </h1>
        {person && <p className="truncate text-xs text-muted md:text-sm" title={person.email}>{person.email}</p>}
      </div>
      {person && <PresenceStatus online={online} />}
    </div>
  )
}

function ChatPrompt({ hasChats, onBrowse }) {
  return (
    <div className="m-auto flex flex-col items-center px-6 py-8 text-center">
      <img src="/simple-chat-logo.webp" width="86" height="86" alt="" className="mb-5" />
      <h2 className="text-2xl font-bold tracking-tight">{hasChats ? 'Your conversations' : 'Start a conversation'}</h2>
      <p className="mt-2 text-sm leading-6 text-muted">
        {hasChats ? 'Choose a chat or find someone new.' : 'Find someone by name or email to send your first message.'}
      </p>
      <button className="primary-button mt-6" type="button" onClick={onBrowse}>
        <Icon name="people" /> Browse people
      </button>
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
  const drafts = useRef(new Map())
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
    <div className="grid min-h-0 flex-1 grid-cols-1 grid-rows-1 border-b border-line md:grid-cols-[18rem_minmax(0,1fr)] lg:grid-cols-[22rem_minmax(0,1fr)]">
      <aside aria-labelledby="chats-title" className={(view === 'chats' ? 'flex ' : 'hidden ') + 'min-h-0 min-w-0 flex-col md:flex md:border-r md:border-line'}>
        <div className="flex min-h-18 shrink-0 items-center justify-between gap-3 px-5 md:min-h-21 md:px-6">
          <h2 id="chats-title" className="text-2xl font-bold tracking-tight">Chats</h2>
          <button
            className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-blue-50 px-3.5 text-sm font-semibold text-accent hover:bg-blue-100"
            type="button"
            onClick={() => setView('people')}
            disabled={opening}
          >
            <Icon name="people" /> People
          </button>
        </div>
        {loading && <LoadingSkeleton label="Loading chats" />}
        {error && <p className="px-6 text-sm" role="alert">{error}</p>}
        {!loading && !error && chats.length === 0 && (
          <>
            <p className="hidden px-6 py-2 text-sm text-muted md:block">No conversations yet.</p>
            <div className="my-auto overflow-y-auto md:hidden">
              <ChatPrompt hasChats={false} onBrowse={() => setView('people')} />
            </div>
          </>
        )}
        {chats.length > 0 && (
          <ChatList chats={chats} userId={user.id} activeId={activeChat?.id} selectChat={selectChat} opening={opening} deletions={deletions} />
        )}
      </aside>
      <div className={(view === 'chats' ? 'hidden ' : 'flex ') + 'relative min-h-0 min-w-0 flex-col overflow-y-auto overscroll-y-contain md:flex'}>
        {view === 'people' && (
          <button
            className="text-button m-2 shrink-0 self-start px-2 md:hidden"
            type="button"
            onClick={() => setView('chats')}
            disabled={opening}
          >
            <Icon name="back" /> Back to chats
          </button>
        )}
        {view === 'people' && <PeoplePage openChat={openChat} opening={opening} />}
        {activeChat && (
          <section key={activeChat.id} aria-labelledby="chat-title" className="panel-enter flex min-h-44 flex-1 flex-col">
            <ChatHeader person={activePerson} onBack={() => setView('chats')} />
            <div className="flex min-h-0 flex-1 flex-col">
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
                drafts={drafts}
                peerId={activePerson?.id}
                onSend={content => sendMessage({ conversationId: activeChat.id, content })}
              />
            </div>
          </section>
        )}
        {view === 'chats' && !loading && <ChatPrompt hasChats={chats.length > 0} onBrowse={() => setView('people')} />}
      </div>
    </div>
  )
}
