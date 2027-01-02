import { useLayoutEffect, useRef, useState } from 'react'
import Icon from './Icon.jsx'
import { useSession } from '../context/SessionContext.jsx'
import { useSocket } from '../context/SocketContext.jsx'

const buttonClass = 'flex min-h-11 w-full items-center justify-between rounded-xl px-3 text-sm font-medium hover:bg-slate-100'

export default function MessageMenu({ message, onClose }) {
  const { user, clearSession } = useSession()
  const { socket, connected } = useSocket()
  const dialog = useRef(null)
  const cancelButton = useRef(null)
  const [scope, setScope] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const everyone = scope === 'everyone'

  useLayoutEffect(() => {
    dialog.current.showModal()
  }, [])

  useLayoutEffect(() => {
    if (!message) dialog.current.close()
  }, [message])

  useLayoutEffect(() => {
    if (scope) cancelButton.current.focus()
  }, [scope])

  async function finishClose(event) {
    const element = event.currentTarget
    await Promise.allSettled(element.getAnimations().map(animation => animation.finished))
    if (element.isConnected) onClose()
  }

  async function remove() {
    if (!message || !connected || busy) return
    setBusy(true)
    setError('')
    try {
      const reply = await socket.timeout(5000).emitWithAck('message:delete', { messageId: message.id, scope })
      if (reply.ok) dialog.current?.close()
      else if (reply.error.code === 'UNAUTHENTICATED') clearSession()
      else setError(reply.error.message)
    } catch {
      setError('Deletion was not confirmed. Try again.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <dialog
      ref={dialog}
      onClose={finishClose}
      aria-labelledby="delete-title"
      aria-describedby={scope ? 'delete-description' : undefined}
      className="message-dialog m-auto w-92 max-w-[90vw] rounded-2xl bg-white p-5 text-ink shadow-2xl backdrop:bg-slate-950/35"
    >
      <h2 id="delete-title" className="flex items-center gap-3 text-lg font-semibold tracking-tight">
        <span className="grid size-10 shrink-0 place-items-center rounded-full bg-red-50 text-red-700"><Icon name="trash" size={20} /></span>
        {scope ? (everyone ? 'Delete for everyone?' : 'Delete for me?') : 'Delete message?'}
      </h2>
      {scope ? (
        <p id="delete-description" className="panel-enter mt-4 text-sm leading-6 text-muted">
          {everyone ? 'Both of you will see a deleted message in its place.' : 'This message will disappear only from your chat, on all your devices.'}
        </p>
      ) : (
        <div className="mt-4 space-y-1 border-y border-line py-2">
          <button type="button" className={buttonClass} onClick={() => setScope('me')}>
            Delete for me <Icon name="chevron" className="text-muted" />
          </button>
          {message?.senderId === user.id && !message.deletedAt && (
            <button type="button" className={buttonClass} onClick={() => setScope('everyone')}>
              Delete for everyone <Icon name="chevron" className="text-muted" />
            </button>
          )}
        </div>
      )}
      {(!connected || error) && <p role="alert" className="mt-2 text-sm">{connected ? error : 'Waiting for connection.'}</p>}
      <div className="mt-4 flex justify-end gap-2">
        <button ref={cancelButton} type="button" className="min-h-11 rounded-xl px-4 text-sm font-medium hover:bg-slate-100" disabled={busy} onClick={() => dialog.current.close()}>Cancel</button>
        {scope && (
          <button type="button" disabled={!connected || busy} onClick={remove} className="min-h-11 rounded-xl bg-red-700 px-5 text-sm font-semibold text-white hover:bg-red-800">
            {busy ? 'Deleting' : 'Delete'}
          </button>
        )}
      </div>
    </dialog>
  )
}
