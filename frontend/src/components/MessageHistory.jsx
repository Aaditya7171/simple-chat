import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useSession } from '../context/SessionContext.jsx'
import { requestJson } from '../lib/api.js'
import { mergeMessages, messageKey } from '../lib/messages.js'

const timestamp = new Intl.DateTimeFormat(undefined, {
  month: 'short',
  day: 'numeric',
  hour: 'numeric',
  minute: '2-digit'
})

const actionClass = 'min-h-11 text-sm font-medium text-blue-700 underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 disabled:opacity-60'

function MessageBubble({ message, outgoing }) {
  return (
    <li className={outgoing ? 'flex justify-end' : 'flex justify-start'}>
      <div className={'min-w-0 max-w-[85%] rounded-lg px-3 py-2 ' + (outgoing ? 'bg-blue-700 text-white' : 'bg-black/5 text-black')}>
        <span className="sr-only">{outgoing ? 'Sent message' : 'Received message'}</span>
        <p className="wrap-anywhere whitespace-pre-wrap text-sm leading-6">{message.content}</p>
        <div className="mt-1 flex flex-wrap items-baseline gap-x-2 text-xs">
          <time dateTime={message.createdAt}>{timestamp.format(new Date(message.createdAt))}</time>
          {outgoing && <span aria-live="polite">{message.sendState ?? 'Sent'}</span>}
        </div>
      </div>
    </li>
  )
}

export default function MessageHistory({ conversationId, userId, liveMessages }) {
  const { clearSession } = useSession()
  const [history, setHistory] = useState(null)
  const [error, setError] = useState('')
  const [loadingOlder, setLoadingOlder] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const paneRef = useRef(null)
  const scrollMove = useRef(null)
  const followNewest = useRef(true)
  const requests = useRef(null)
  const path = '/api/conversations/' + encodeURIComponent(conversationId) + '/messages'
  const messages = mergeMessages(history?.messages ?? [], liveMessages)

  useEffect(() => {
    const controller = new AbortController()
    requests.current = controller

    async function loadNewest() {
      try {
        const data = await requestJson(path, { signal: controller.signal })
        if (controller.signal.aborted) return
        scrollMove.current = 'bottom'
        setHistory({ messages: data.messages, nextCursor: data.nextCursor })
      } catch (error) {
        if (controller.signal.aborted) return
        if (error.status === 401) clearSession()
        else setError(error.code ? error.message : 'Could not load messages.')
      }
    }

    loadNewest()
    return () => controller.abort()
  }, [path, attempt, clearSession])

  useLayoutEffect(() => {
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

  function handleScroll(event) {
    const pane = event.currentTarget
    followNewest.current = pane.scrollHeight - pane.scrollTop - pane.clientHeight <= 80
  }

  async function loadOlder() {
    if (!history?.nextCursor || loadingOlder) return
    const signal = requests.current.signal
    setLoadingOlder(true)
    setError('')
    try {
      const data = await requestJson(path + '?before=' + encodeURIComponent(history.nextCursor), { signal })
      if (signal.aborted) return
      const anchor = paneRef.current?.querySelector('li')
      if (anchor) scrollMove.current = { anchor, top: anchor.getBoundingClientRect().top }
      setHistory(current => ({
        messages: mergeMessages(current.messages, data.messages),
        nextCursor: data.nextCursor
      }))
    } catch (error) {
      if (signal.aborted) return
      if (error.status === 401) clearSession()
      else setError(error.code ? error.message : 'Could not load older messages.')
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
      className="mt-4 h-[48dvh] max-h-[36rem] overflow-y-auto rounded-sm py-2 pr-2 [overflow-anchor:none] focus-visible:outline-2 focus-visible:outline-blue-700 sm:h-[60dvh]"
    >
      {!history && error && (
        <div className="mb-3">
          <p className="text-sm" role="alert">{error}</p>
          <button className={actionClass} type="button" onClick={retryNewest}>Try again</button>
        </div>
      )}
      {!history && !error && <p className="mb-3 text-sm" role="status">Loading messages</p>}
      {history && messages.length === 0 && <p className="text-sm">No messages yet.</p>}
      {history?.nextCursor && (
        <div className="mb-3 text-center">
          <button className={actionClass} type="button" onClick={loadOlder} disabled={loadingOlder}>
            {loadingOlder ? 'Loading older messages' : 'Load older messages'}
          </button>
          {error && <p className="text-sm" role="alert">{error}</p>}
        </div>
      )}
      {messages.length > 0 && (
        <ul className="space-y-3" role="list">
          {messages.map(message => (
            <MessageBubble key={messageKey(message)} message={message} outgoing={message.senderId === userId} />
          ))}
        </ul>
      )}
    </div>
  )
}
