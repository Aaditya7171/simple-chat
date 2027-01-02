import { useState } from 'react'
import { useSocket } from '../context/SocketContext.jsx'

export default function MessageComposer({ onSend }) {
  const { connected } = useSocket()
  const [draft, setDraft] = useState('')
  const content = draft.trim()

  function submit(event) {
    event.preventDefault()
    if (connected && content && onSend(content)) setDraft('')
  }

  function handleKeyDown(event) {
    if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault()
      event.currentTarget.form.requestSubmit()
    }
  }

  return (
    <div className="mt-2 border-t border-black/15 pt-3">
      <form className="flex items-end gap-2" onSubmit={submit}>
        <label htmlFor="message-draft" className="sr-only">Message</label>
        <textarea
          id="message-draft"
          className="min-w-0 flex-1 resize-none rounded-md border border-black/25 px-3 py-2 text-base focus-visible:outline-2 focus-visible:outline-blue-700"
          rows={2}
          maxLength={4000}
          placeholder="Write a message"
          value={draft}
          onChange={event => setDraft(event.target.value)}
          onKeyDown={handleKeyDown}
        />
        <button
          className="min-h-11 rounded-md bg-blue-700 px-4 text-sm font-medium text-white hover:bg-blue-800 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-blue-700 disabled:opacity-60"
          type="submit"
          disabled={!connected || !content}
        >
          Send
        </button>
      </form>
      {!connected && <p className="mt-2 text-sm" role="status">Chat connection unavailable.</p>}
    </div>
  )
}
