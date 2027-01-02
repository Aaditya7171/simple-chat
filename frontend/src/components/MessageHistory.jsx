import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useSession } from '../context/SessionContext.jsx'
import { useSocket } from '../context/SocketContext.jsx'
import { useMessageScroll } from '../hooks/useMessageScroll.js'
import { useVisibleReceipts } from '../hooks/useVisibleReceipts.js'
import { requestJson } from '../lib/api.js'
import { compareMessages, historyPath, mergeMessages, messageKey, messageText, visibleMessage } from '../lib/messages.js'
import Icon from './Icon.jsx'
import LoadingSkeleton from './LoadingSkeleton.jsx'
import MessageMenu from './MessageMenu.jsx'
import MessageTime from './MessageTime.jsx'

const fullDate = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' })

function dayLabel(date, today, yesterday) {
  if (date.toDateString() === today) return 'Today'
  if (date.toDateString() === yesterday) return 'Yesterday'
  return fullDate.format(date)
}

function sendLabel(message) {
  if (message.sendState) return message.sendState
  if (message.readAt) return 'Read'
  if (message.deliveredAt) return 'Delivered'
  return 'Sent'
}

function MessageBubble({ message, userId, connected, onRetry, onMenu, arriving, separator, grouped }) {
  const outgoing = message.senderId === userId
  const unread = !message.deletedAt && message.receiverId === userId && !message.readAt
  const hold = useRef(null)

  function cancelHold() {
    clearTimeout(hold.current)
    hold.current = null
  }

  useEffect(() => cancelHold, [])

  function finishHold(event) {
    if (event.pointerType === 'touch' && hold.current) {
      event.currentTarget.focus({ preventScroll: true })
    }
    cancelHold()
  }

  function startHold(event) {
    if (event.pointerType === 'touch' && !message.sendState) {
      hold.current = setTimeout(() => {
        hold.current = null
        onMenu(message.id)
      }, 500)
    }
  }

  return (
    <li className={grouped ? 'mt-1' : 'mt-3 first:mt-0'}>
      {separator && (
        <div className="flex items-center gap-4 pt-1 pb-4 text-xs font-medium text-muted">
          <span className="h-px flex-1 bg-line" />
          <time dateTime={message.createdAt}>{separator}</time>
          <span className="h-px flex-1 bg-line" />
        </div>
      )}
      <div data-message="" className={'group flex items-center ' + (outgoing ? 'flex-row-reverse' : '')} data-unread-id={unread ? message.id : undefined}>
        <div
          data-arrival={arriving ? (outgoing ? 'outgoing' : 'incoming') : undefined}
          className={'min-w-0 max-w-[85%] rounded-2xl px-3.5 py-2.5 md:max-w-[75%] ' + (outgoing ? 'rounded-br-md bg-accent text-white' : 'rounded-bl-md bg-slate-100')}
          tabIndex={message.sendState ? undefined : -1}
          onPointerDown={startHold}
          onPointerUp={finishHold}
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
            aria-haspopup="dialog"
            className="size-11 shrink-0 rounded-full text-lg leading-none text-muted hover:bg-blue-50 pointer-events-none opacity-0 group-hover:pointer-events-auto group-hover:opacity-100 group-focus-within:pointer-events-auto group-focus-within:opacity-100"
            onClick={() => onMenu(message.id)}
          >
            &hellip;
          </button>
        )}
      </div>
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
  const olderTrigger = useRef(null)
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

  const { paneRef, trackPosition, preservePosition, jumpToLatest, showJump, newCount } = useMessageScroll(messages, userId)
  useVisibleReceipts({ paneRef, messages, connected, conversationId, confirmRead })

  useEffect(() => {
    const controller = new AbortController()
    const { signal } = controller
    requests.current = controller
    const oldest = historyRef.current?.messages[0]
    setRefreshing(true)
    setLoadingOlder(false)
    setOlderError('')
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

        preservePosition()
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
  }, [conversationId, connectionVersion, attempt, clearSession, confirmDelivered, preservePosition])

  useLayoutEffect(() => {
    historyRef.current = history
  }, [history])

  const cursor = history?.nextCursor
  const loadOlder = useCallback(async () => {
    if (!cursor || loadingOlder || refreshing) return
    const signal = requests.current.signal
    setLoadingOlder(true)
    setOlderError('')
    try {
      const data = await requestJson(historyPath(conversationId, { before: cursor }), { signal })
      if (signal.aborted) return
      confirmDelivered(data.messages)
      preservePosition()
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
  }, [cursor, loadingOlder, refreshing, conversationId, clearSession, confirmDelivered, preservePosition])

  useEffect(() => {
    if (!cursor || loadingOlder || refreshing || olderError || error) return
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) {
        observer.disconnect()
        loadOlder()
      }
    }, { root: paneRef.current, rootMargin: '180px 0px 0px' })
    observer.observe(olderTrigger.current)
    return () => observer.disconnect()
  }, [cursor, loadingOlder, refreshing, olderError, error, loadOlder, paneRef])

  function retryNewest() {
    setError('')
    setAttempt(current => current + 1)
  }

  const now = new Date()
  const today = now.toDateString()
  now.setDate(now.getDate() - 1)
  const yesterday = now.toDateString()

  return (
    <div className="relative flex min-h-0 flex-1 flex-col">
      <div
        ref={paneRef}
        role="region"
        aria-label="Message history"
        tabIndex={0}
        onScroll={trackPosition}
        className="relative min-h-0 flex-1 overflow-y-auto overscroll-y-contain px-4 pt-4 pb-1 [overflow-anchor:none] focus-visible:-outline-offset-2 md:px-7"
      >
        {error && (
          <div className="mb-3">
            <p className="text-sm" role="alert">{error}</p>
            <button className="text-button" type="button" onClick={retryNewest}>Try again</button>
          </div>
        )}
        {!history && !error && !messages.length && <LoadingSkeleton layout="messages" label="Loading messages" />}
        {history && messages.length === 0 && !cursor && <p className="grid h-full place-items-center text-sm text-muted">No messages yet.</p>}
        {cursor && (
          <div ref={olderTrigger} className="flex h-11 items-center justify-center gap-2 text-xs">
            {loadingOlder && <LoadingSkeleton layout="older" label="Loading older messages" />}
            {olderError && (
              <>
                <p role="alert">{olderError}</p>
                <button className="text-button shrink-0" type="button" onClick={loadOlder}>Retry</button>
              </>
            )}
          </div>
        )}
        {messages.length > 0 && (
          <ul role="list">
            {messages.map((message, index) => {
              const previous = messages[index - 1]
              const date = new Date(message.createdAt)
              const previousDate = previous && new Date(previous.createdAt)
              const newDay = !previousDate || previousDate.toDateString() !== date.toDateString()
              const grouped = !newDay && previous.senderId === message.senderId &&
                date - previousDate <= 5 * 60 * 1000
              const key = messageKey(message)
              return (
                <MessageBubble
                  key={key}
                  message={message}
                  separator={newDay ? dayLabel(date, today, yesterday) : null}
                  grouped={grouped}
                  arriving={arrivals.has(key)}
                  userId={userId}
                  onMenu={setSelectedId}
                  connected={connected}
                  onRetry={onRetry}
                />
              )
            })}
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
      {showJump && (
        <button
          type="button"
          className={'panel-enter absolute bottom-0 left-1/2 flex h-11 min-w-11 -translate-x-1/2 items-center justify-center gap-2 rounded-full border text-sm font-semibold whitespace-nowrap shadow-md ' +
            (newCount ? 'border-white bg-accent px-4 text-white hover:bg-blue-800' : 'border-line bg-white text-accent hover:bg-blue-50')}
          onClick={jumpToLatest}
          title="Jump to latest message"
        >
          <span className={newCount ? '' : 'sr-only'} aria-live="polite">
            {newCount ? newCount + (newCount === 1 ? ' new message' : ' new messages') : 'Jump to latest message'}
          </span>
          <Icon name="down" size={19} />
        </button>
      )}
    </div>
  )
}
