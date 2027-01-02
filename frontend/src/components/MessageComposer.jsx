import { useRef, useState } from 'react'
import EmojiPicker from './EmojiPicker.jsx'
import { useSocket } from '../context/SocketContext.jsx'
import { useTyping } from '../hooks/useTyping.js'

export default function MessageComposer({ conversationId, peerId, onSend }) {
  const { connected } = useSocket()
  const { peerTyping, updateTyping, stopTyping } = useTyping(conversationId, peerId)
  const [draft, setDraft] = useState('')
  const input = useRef(null)
  const content = draft.trim()
  const typingStatus = peerTyping ? 'Typing...' : ''
  const status = connected ? typingStatus : 'Chat connection unavailable.'

  function submit(event) {
    event.preventDefault()
    if (connected && content && onSend(content)) {
      stopTyping()
      setDraft('')
    }
  }

  function handleKeyDown(event) {
    if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault()
      event.currentTarget.form.requestSubmit()
    }
  }

  function changeDraft(value) {
    setDraft(value)
    updateTyping(value)
  }

  function insertEmoji(emoji) {
    const field = input.current
    const { selectionStart, selectionEnd } = field
    const value = draft.slice(0, selectionStart) + emoji + draft.slice(selectionEnd)
    field.focus()
    if (value.length > field.maxLength) return
    changeDraft(value)
    const caret = selectionStart + emoji.length
    requestAnimationFrame(() => field.setSelectionRange(caret, caret))
  }

  return (
    <div className="shrink-0 border-t border-black/15 pt-1 md:pt-3">
      <p className="mb-1 min-h-5 text-sm text-black/70" role="status">{status}</p>
      <form className="flex items-end gap-2" onSubmit={submit}>
        <EmojiPicker onSelect={insertEmoji} />
        <label htmlFor="message-draft" className="sr-only">Message</label>
        <textarea
          ref={input}
          id="message-draft"
          className="h-11 min-w-0 flex-1 resize-none rounded-md border border-black/25 px-3 py-2 text-base focus-visible:outline-2 focus-visible:outline-blue-700 md:h-auto"
          rows={2}
          maxLength={4000}
          placeholder="Write a message"
          value={draft}
          onChange={event => changeDraft(event.target.value)}
          onBlur={stopTyping}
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
    </div>
  )
}
