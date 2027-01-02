export default function PresenceStatus({ online }) {
  if (typeof online !== 'boolean') return null

  return (
    <span className="inline-flex shrink-0 items-center gap-1.5 text-xs font-medium text-muted" role="status">
      <span aria-hidden="true" className={'size-2 rounded-full ' + (online ? 'bg-emerald-500' : 'bg-slate-400')} />
      {online ? 'Online' : 'Offline'}
    </span>
  )
}
