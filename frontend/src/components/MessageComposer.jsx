import { useRef, useState } from 'react'
import Icon from './Icon.jsx'
import EmojiPicker from './EmojiPicker.jsx'
import { useSocket } from '../context/SocketContext.jsx'
import { useTyping } from '../hooks/useTyping.js'

export default function MessageComposer({ conversationId, peerId, drafts, onSend }) {
  const { connected } = useSocket()
  const { peerTyping, updateTyping, stopTyping } = useTyping(conversationId, peerId)
  const [draft, setDraft] = useState(() => drafts.current.get(conversationId) ?? '')
  const [sentCount, setSentCount] = useState(0)
  const input = useRef(null)
  const content = draft.trim()

  function submit(event) {
    event.preventDefault()
    if (connected && content && onSend(content)) {
      changeDraft('')
      setSentCount(count => count + 1)
      input.current.focus({ preventScroll: true })
    }
  }

  function handleKeyDown(event) {
    if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault()
      event.currentTarget.form.requestSubmit()
    }
  }

  function changeDraft(value) {
    if (value) drafts.current.set(conversationId, value)
    else drafts.current.delete(conversationId)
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
    <div className="composer shrink-0 px-3 pb-3 md:px-7 md:pb-5">
      <p className="mb-1 flex min-h-5 items-center gap-1.5 px-1 text-xs font-medium leading-5 text-muted" role="status">
        {!connected && 'Chat connection unavailable.'}
        {connected && peerTyping && (
          <>
            Typing
            <span className="typing-dots" aria-hidden="true"><span /><span /><span /></span>
          </>
        )}
      </p>
      <form className="flex items-end gap-1 rounded-2xl border border-slate-300 bg-white p-1.5 shadow-xs has-[textarea:focus]:border-accent has-[textarea:focus]:ring-3 has-[textarea:focus]:ring-blue-100 md:gap-2" onSubmit={submit}>
        <EmojiPicker onSelect={insertEmoji} />
        <textarea
          ref={input}
          id="message-draft"
          aria-label="Message"
          className="max-h-[min(8rem,28cqh)] min-h-11 min-w-0 flex-1 resize-none py-2.5 text-base leading-6 placeholder:text-slate-500 outline-none [field-sizing:content]"
          rows={1}
          maxLength={4000}
          placeholder="Write a message"
          value={draft}
          onChange={event => changeDraft(event.target.value)}
          onBlur={stopTyping}
          onKeyDown={handleKeyDown}
        />
        <button
          className="primary-button min-w-11 px-3 sm:px-5"
          type="submit"
          disabled={!connected || !content}
        >
          <span className="max-sm:sr-only">Send</span>
          <Icon key={sentCount} name="send" size={19} className={sentCount ? 'send-feedback' : undefined} />
        </button>
      </form>
    </div>
  )
}
