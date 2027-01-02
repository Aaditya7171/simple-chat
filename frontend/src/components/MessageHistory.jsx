import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useSession } from '../context/SessionContext.jsx'
import { useSocket } from '../context/SocketContext.jsx'
import { useVisibleReceipts } from '../hooks/useVisibleReceipts.js'
import { requestJson } from '../lib/api.js'
import { compareMessages, historyPath, mergeMessages, messageKey } from '../lib/messages.js'

const timestamp = new Intl.DateTimeFormat(undefined, {
  month: 'short',
  day: 'numeric',
  hour: 'numeric',
  minute: '2-digit'
})

const actionClass = 'min-h-11 text-sm font-medium text-blue-700 underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 disabled:opacity-60'

function sendLabel(message) {
  if (message.sendState) return message.sendState
  if (message.readAt) return 'Read'
  if (message.deliveredAt) return 'Delivered'
  return 'Sent'
}

function MessageBubble({ message, outgoing, unread, connected, onRetry }) {
  return (
    <li className={outgoing ? 'flex justify-end' : 'flex justify-start'} data-unread-id={unread ? message.id : undefined}>
      <div className={'min-w-0 max-w-[85%] rounded-lg px-3 py-2 ' + (outgoing ? 'bg-blue-700 text-white' : 'bg-black/5 text-black')}>
        <span className="sr-only">{outgoing ? 'Sent message' : 'Received message'}</span>
        <p className="wrap-anywhere whitespace-pre-wrap text-sm leading-6">{message.content}</p>
        <div className="mt-1 flex flex-wrap items-baseline gap-x-2 text-xs">
          <time dateTime={message.createdAt}>{timestamp.format(new Date(message.createdAt))}</time>
          {outgoing && <span aria-live="polite">{sendLabel(message)}</span>}
          {outgoing && message.sendState === 'Unconfirmed' && (
            <button
              type="button"
              className="min-h-11 px-2 text-sm font-medium underline underline-offset-4 disabled:opacity-60"
              disabled={!connected}
              onClick={() => onRetry(message)}
            >
              Retry
            </button>
          )}
        </div>
      </div>
    </li>
  )
}

export default function MessageHistory({ conversationId, userId, liveMessages, statuses, confirmDelivered, confirmRead, onRetry }) {
  const { clearSession } = useSession()
  const { connected, connectionVersion } = useSocket()
  const [history, setHistory] = useState(null)
  const [error, setError] = useState('')
  const [olderError, setOlderError] = useState('')
  const [loadingOlder, setLoadingOlder] = useState(false)
  const [refreshing, setRefreshing] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const paneRef = useRef(null)
  const scrollMove = useRef(null)
  const followNewest = useRef(true)
  const requests = useRef(null)
  const historyRef = useRef(null)
  const messages = useMemo(() => (
    mergeMessages(history?.messages ?? [], liveMessages).map(message => {
      const status = statuses[message.id]
      if (!status) return message
      return {
        ...message,
        deliveredAt: message.deliveredAt ?? status.deliveredAt,
        readAt: message.readAt ?? status.readAt
      }
    })
  ), [history, liveMessages, statuses])

  useVisibleReceipts({ paneRef, messages, connected, conversationId, confirmRead })

  useEffect(() => {
    const controller = new AbortController()
    const { signal } = controller
    requests.current = controller
    const oldest = historyRef.current?.messages[0]
    setRefreshing(true)
    setLoadingOlder(false)
    setError('')

    async function loadNewest() {
      try {
        const refreshed = []
        let before
        do {
          const page = await requestJson(historyPath(conversationId, { before }), { signal })
          if (signal.aborted) return
          refreshed.push(...page.messages)
          confirmDelivered(page.messages)
          before = page.nextCursor
          const first = page.messages[0]
          if (!oldest || !first || compareMessages(first, oldest) <= 0) break
        } while (before)

        if (!historyRef.current) {
          scrollMove.current = 'bottom'
        } else if (!followNewest.current) {
          const anchor = paneRef.current?.querySelector('li')
          if (anchor) scrollMove.current = { anchor, top: anchor.getBoundingClientRect().top }
        }
        setHistory(current => ({
          messages: mergeMessages(current?.messages ?? [], refreshed),
          nextCursor: before
        }))
      } catch (error) {
        if (signal.aborted) return
        if (error.status === 401) clearSession()
        else setError(error.code ? error.message : 'Could not load messages.')
      } finally {
        if (!signal.aborted) setRefreshing(false)
      }
    }

    loadNewest()
    return () => controller.abort()
  }, [conversationId, connectionVersion, attempt, clearSession, confirmDelivered])

  useLayoutEffect(() => {
    historyRef.current = history
    const pane = paneRef.current
    const move = scrollMove.current
    if (!pane) return
    if (move === 'bottom' || (!move && followNewest.current)) {
      pane.scrollTop = pane.scrollHeight
    } else if (move) {
      pane.scrollTop += move.anchor.getBoundingClientRect().top - move.top
    }
    scrollMove.current = null
  }, [history, liveMessages])

  useLayoutEffect(() => {
    const pane = paneRef.current
    const observer = new ResizeObserver(() => {
      if (followNewest.current) pane.scrollTop = pane.scrollHeight
    })
    observer.observe(pane)
    return () => observer.disconnect()
  }, [])

  function handleScroll(event) {
    const pane = event.currentTarget
    followNewest.current = pane.scrollHeight - pane.scrollTop - pane.clientHeight <= 80
  }

  async function loadOlder() {
    if (!history?.nextCursor || loadingOlder || refreshing) return
    const signal = requests.current.signal
    setLoadingOlder(true)
    setOlderError('')
    try {
      const data = await requestJson(historyPath(conversationId, { before: history.nextCursor }), { signal })
      if (signal.aborted) return
      confirmDelivered(data.messages)
      const anchor = paneRef.current?.querySelector('li')
      if (anchor) scrollMove.current = { anchor, top: anchor.getBoundingClientRect().top }
      setHistory(current => ({
        messages: mergeMessages(current.messages, data.messages),
        nextCursor: data.nextCursor
      }))
    } catch (error) {
      if (signal.aborted) return
      if (error.status === 401) clearSession()
      else setOlderError(error.code ? error.message : 'Could not load older messages.')
    } finally {
      if (!signal.aborted) setLoadingOlder(false)
    }
  }

  function retryNewest() {
    setError('')
    setAttempt(current => current + 1)
  }

  return (
    <div
      ref={paneRef}
      role="region"
      aria-label="Message history"
      tabIndex={0}
      onScroll={handleScroll}
      className="min-h-0 flex-1 overflow-y-auto rounded-sm py-2 pr-2 [overflow-anchor:none] focus-visible:outline-2 focus-visible:outline-blue-700"
    >
      {error && (
        <div className="mb-3">
          <p className="text-sm" role="alert">{error}</p>
          <button className={actionClass} type="button" onClick={retryNewest}>Try again</button>
        </div>
      )}
      {!history && !error && <p className="mb-3 text-sm" role="status">Loading messages</p>}
      {history && messages.length === 0 && <p className="text-sm">No messages yet.</p>}
      {history?.nextCursor && (
        <div className="mb-3 text-center">
          <button className={actionClass} type="button" onClick={loadOlder} disabled={loadingOlder || refreshing}>
            {loadingOlder ? 'Loading older messages' : 'Load older messages'}
          </button>
          {olderError && <p className="text-sm" role="alert">{olderError}</p>}
        </div>
      )}
      {messages.length > 0 && (
        <ul className="space-y-3" role="list">
          {messages.map(message => (
            <MessageBubble
              key={messageKey(message)}
              message={message}
              outgoing={message.senderId === userId}
              connected={connected}
              onRetry={onRetry}
              unread={message.receiverId === userId && !message.readAt}
            />
          ))}
        </ul>
      )}
    </div>
  )
}
