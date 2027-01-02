import { useEffect, useRef, useState } from 'react'
import { useSession } from '../context/SessionContext.jsx'
import { useSocket } from '../context/SocketContext.jsx'

const buttonClass = 'min-h-11 rounded-md px-3 text-sm font-medium text-blue-700 hover:bg-blue-50 disabled:opacity-50'

export default function MessageMenu({ message, onClose }) {
  const { user, clearSession } = useSession()
  const { socket, connected } = useSocket()
  const dialog = useRef(null)
  const [scope, setScope] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const everyone = scope === 'everyone'

  useEffect(() => {
    dialog.current.showModal()
  }, [])

  async function remove() {
    if (!connected || busy) return
    setBusy(true)
    setError('')
    try {
      const reply = await socket.timeout(5000).emitWithAck('message:delete', { messageId: message.id, scope })
      if (reply.ok) onClose()
      else if (reply.error.code === 'UNAUTHENTICATED') clearSession()
      else setError(reply.error.message)
    } catch {
      setError('Deletion was not confirmed. Try again.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <dialog ref={dialog} onCancel={onClose} aria-labelledby="delete-title" className="m-auto w-80 max-w-[90vw] rounded-xl bg-white p-5 text-black shadow-lg backdrop:bg-black/30">
      <h2 id="delete-title" className="font-semibold">Delete message?</h2>
      {scope ? (
        <p className="mt-2 text-sm">
          {everyone ? 'Both of you will see a deleted message in its place.' : 'This message will disappear only from your chat, on all your devices.'}
        </p>
      ) : (
        <div className="mt-3 flex flex-col items-start">
          <button type="button" className={buttonClass} onClick={() => setScope('me')}>Delete for me</button>
          {message.senderId === user.id && !message.deletedAt && (
            <button type="button" className={buttonClass} onClick={() => setScope('everyone')}>Delete for everyone</button>
          )}
        </div>
      )}
      {(!connected || error) && <p role="alert" className="mt-2 text-sm">{connected ? error : 'Waiting for connection.'}</p>}
      <div className="mt-3 flex justify-end gap-2">
        <button type="button" className={buttonClass} disabled={busy} onClick={onClose}>Cancel</button>
        {scope && (
          <button type="button" disabled={!connected || busy} onClick={remove} className="min-h-11 rounded-md bg-blue-700 px-4 text-sm font-medium text-white disabled:opacity-50">
            {busy ? 'Deleting' : 'Delete'}
          </button>
        )}
      </div>
    </dialog>
  )
}
