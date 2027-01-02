import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useSession } from '../context/SessionContext.jsx'
import { useSocket } from '../context/SocketContext.jsx'
import { useVisibleReceipts } from '../hooks/useVisibleReceipts.js'
import { requestJson } from '../lib/api.js'
import { compareMessages, historyPath, mergeMessages, messageKey, messageText, visibleMessage } from '../lib/messages.js'
import Icon from './Icon.jsx'
import MessageMenu from './MessageMenu.jsx'
import MessageTime from './MessageTime.jsx'

function sendLabel(message) {
  if (message.sendState) return message.sendState
  if (message.readAt) return 'Read'
  if (message.deliveredAt) return 'Delivered'
  return 'Sent'
}

function MessageBubble({ message, userId, connected, onRetry, onMenu, arriving }) {
  const outgoing = message.senderId === userId
  const unread = !message.deletedAt && message.receiverId === userId && !message.readAt
  const hold = useRef(null)

  function cancelHold() {
    clearTimeout(hold.current)
  }

  useEffect(() => cancelHold, [])

  function startHold(event) {
    if (event.pointerType === 'touch' && !message.sendState) {
      hold.current = setTimeout(() => onMenu(message.id), 500)
    }
  }

  return (
    <li className={'group flex items-center ' + (outgoing ? 'flex-row-reverse' : '')} data-unread-id={unread ? message.id : undefined}>
      <div
        data-arrival={arriving ? (outgoing ? 'outgoing' : 'incoming') : undefined}
        className={'min-w-0 max-w-[85%] rounded-2xl px-3.5 py-2.5 md:max-w-[75%] ' + (outgoing ? 'rounded-br-md bg-accent text-white' : 'rounded-bl-md bg-slate-100')}
        onPointerDown={startHold}
        onPointerUp={cancelHold}
        onPointerCancel={cancelHold}
        onPointerLeave={cancelHold}
      >
        <span className="sr-only">{outgoing ? 'Sent message' : 'Received message'}</span>
        <p className={'wrap-anywhere whitespace-pre-wrap text-[15px] leading-5.5 ' + (message.deletedAt ? 'italic' : '')}>{messageText(message, userId)}</p>
        <div className={'mt-1 flex flex-wrap items-center gap-x-2 text-xs ' + (outgoing ? 'justify-end text-blue-50' : 'text-muted')}>
          <MessageTime value={message.createdAt} />
          {outgoing && !message.deletedAt && (
            <span className="inline-flex items-center gap-1" aria-live="polite">
              {!message.sendState && <Icon name={message.deliveredAt || message.readAt ? 'checks' : 'check'} size={16} />}
              {sendLabel(message)}
            </span>
          )}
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
      {!message.sendState && (
        <button
          type="button"
          aria-label="Message options"
          className="size-11 shrink-0 rounded-full text-lg leading-none text-muted hover:bg-blue-50 pointer-fine:opacity-0 group-hover:opacity-100 focus-visible:opacity-100"
          onClick={() => onMenu(message.id)}
        >
          &hellip;
        </button>
      )}
    </li>
  )
}

export default function MessageHistory({ conversationId, userId, liveMessages, deletions, statuses, confirmDelivered, confirmRead, onRetry }) {
  const { clearSession } = useSession()
  const { connected, connectionVersion } = useSocket()
  const [history, setHistory] = useState(null)
  const [selectedId, setSelectedId] = useState(null)
  const [error, setError] = useState('')
  const [olderError, setOlderError] = useState('')
  const [loadingOlder, setLoadingOlder] = useState(false)
  const [refreshing, setRefreshing] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const paneRef = useRef(null)
  const paneSize = useRef(null)
  const scrollMove = useRef(null)
  const followNewest = useRef(true)
  const requests = useRef(null)
  const historyRef = useRef(null)
  const [initialLiveKeys] = useState(() => new Set(liveMessages.map(messageKey)))
  const arrivals = useMemo(() => new Set(
    liveMessages.map(messageKey).filter(key => !initialLiveKeys.has(key))
  ), [liveMessages, initialLiveKeys])
  const messages = useMemo(() => (
    mergeMessages(history?.messages ?? [], liveMessages).map(item => {
      const message = visibleMessage(item, deletions)
      if (!message || message.deletedAt) return message
      const status = statuses[message.id]
      if (!status) return message
      return {
        ...message,
        deliveredAt: message.deliveredAt ?? status.deliveredAt,
        readAt: message.readAt ?? status.readAt
      }
    }).filter(Boolean)
  ), [history, liveMessages, statuses, deletions])
  const selected = selectedId && messages.find(message => message.id === selectedId)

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
        setHistory({
          messages: mergeMessages([], refreshed),
          nextCursor: before
        })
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
  }, [history, liveMessages, deletions])

  useLayoutEffect(() => {
    const pane = paneRef.current
    const observer = new ResizeObserver(() => {
      paneSize.current = { width: pane.clientWidth, height: pane.clientHeight }
      if (followNewest.current) pane.scrollTop = pane.scrollHeight
    })
    observer.observe(pane)
    return () => observer.disconnect()
  }, [])

  function handleScroll(event) {
    const pane = event.currentTarget
    const size = paneSize.current
    if (!size || size.width !== pane.clientWidth || size.height !== pane.clientHeight) return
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
      className="relative min-h-0 flex-1 overflow-y-auto overscroll-y-contain px-4 pt-5 pb-1 [overflow-anchor:none] focus-visible:-outline-offset-2 md:px-7"
    >
      {error && (
        <div className="mb-3">
          <p className="text-sm" role="alert">{error}</p>
          <button className="text-button" type="button" onClick={retryNewest}>Try again</button>
        </div>
      )}
      {!history && !error && <p className="mb-3 text-center text-sm text-muted" role="status">Loading messages</p>}
      {history && messages.length === 0 && <p className="grid h-full place-items-center text-sm text-muted">No messages yet.</p>}
      {history?.nextCursor && (
        <div className="mb-3 text-center">
          <button className="text-button" type="button" onClick={loadOlder} disabled={loadingOlder || refreshing}>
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
              arriving={arrivals.has(messageKey(message))}
              userId={userId}
              onMenu={setSelectedId}
              connected={connected}
              onRetry={onRetry}
            />
          ))}
        </ul>
      )}
      {selectedId && (
        <MessageMenu
          key={selectedId}
          message={selected}
          onClose={() => setSelectedId(null)}
        />
      )}
    </div>
  )
}
