import { useEffect, useRef, useState } from 'react'

const emojis = [
  0x1f600, 0x1f602, 0x1f605, 0x1f609, 0x1f60a, 0x1f60d,
  0x1f970, 0x1f60e, 0x1f914, 0x1f62e, 0x1f622, 0x1f62d,
  0x1f44b, 0x1f44d, 0x1f44e, 0x1f44f, 0x1f64c, 0x1f64f,
  0x2764, 0x1f499, 0x1f389, 0x1f525, 0x2728, 0x1f680
].map(code => code === 0x2764 ? String.fromCodePoint(code, 0xfe0f) : String.fromCodePoint(code))

export default function EmojiPicker({ onSelect }) {
  const [open, setOpen] = useState(false)
  const picker = useRef(null)
  const trigger = useRef(null)

  useEffect(() => {
    if (!open) return
    function closeOutside(event) {
      if (!picker.current.contains(event.target)) setOpen(false)
    }
    document.addEventListener('pointerdown', closeOutside)
    document.addEventListener('focusin', closeOutside)
    return () => {
      document.removeEventListener('pointerdown', closeOutside)
      document.removeEventListener('focusin', closeOutside)
    }
  }, [open])

  function handleKeyDown(event) {
    if (event.key === 'Escape') {
      setOpen(false)
      trigger.current.focus()
    }
  }

  return (
    <div className="relative" ref={picker} onKeyDown={handleKeyDown}>
      <button
        ref={trigger}
        type="button"
        aria-label="Choose emoji"
        aria-expanded={open}
        aria-controls="emoji-options"
        className="emoji-trigger grid size-11 place-items-center rounded-xl text-muted hover:bg-blue-50 hover:text-accent aria-expanded:bg-blue-50 aria-expanded:text-accent"
        onClick={() => setOpen(!open)}
      >
        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
          <circle cx="12" cy="12" r="9" />
          <path d="M9 10h.01M15 10h.01M8 14q4 5 8 0" />
        </svg>
      </button>
      <div
        id="emoji-options"
        role="group"
        aria-label="Emojis"
        hidden={!open}
        inert={!open}
        className="emoji-options absolute bottom-full -left-1.5 z-10 mb-4 grid max-h-[45cqh] w-71 max-w-[85vw] grid-cols-6 overflow-y-auto overscroll-contain rounded-2xl border border-line bg-white p-2 shadow-xl shadow-slate-900/10"
      >
        {emojis.map(emoji => (
          <button
            key={emoji}
            type="button"
            className="h-11 rounded-xl text-xl hover:bg-blue-50 focus-visible:bg-blue-50"
            onClick={() => {
              setOpen(false)
              onSelect(emoji)
            }}
          >
            {emoji}
          </button>
        ))}
      </div>
    </div>
  )
}
