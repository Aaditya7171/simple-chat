export default function PresenceStatus({ online }) {
  if (typeof online !== 'boolean') return null

  return (
    <span className={online ? 'font-medium text-blue-700' : 'text-black/70'} role="status">
      {online ? 'Online' : 'Offline'}
    </span>
  )
}
