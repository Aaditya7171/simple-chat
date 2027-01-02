export default function LoadingSkeleton({ layout = 'list', label }) {
  return (
    <div role="status" className="relative overflow-hidden motion-safe:animate-pulse">
      <span className="sr-only">{label}</span>
      {layout === 'list' && (
        <div className="space-y-7 px-6 py-4">
          {['w-3/5', 'w-2/5', 'w-1/2'].map(width => (
            <div key={width} className="flex items-center gap-3">
              <div className="size-11 rounded-full bg-slate-100" />
              <div className="flex-1 space-y-2">
                <div className={'h-3 rounded-full bg-slate-200 ' + width} />
                <div className="h-3 w-4/5 rounded-full bg-slate-100" />
              </div>
            </div>
          ))}
        </div>
      )}
      {layout === 'messages' && (
        <div className="flex flex-col gap-4">
          <div className="h-14 w-2/5 rounded-2xl rounded-bl-md bg-slate-100" />
          <div className="h-14 w-1/3 self-end rounded-2xl rounded-br-md bg-blue-50" />
          <div className="h-16 w-3/5 rounded-2xl rounded-bl-md bg-slate-100" />
        </div>
      )}
      {layout === 'profile' && <div className="mx-auto mt-6 size-20 rounded-full bg-slate-100" />}
      {layout === 'session' && <div className="mx-auto h-7 w-2/3 rounded-lg bg-slate-100" />}
      {layout === 'older' && <div className="mx-auto h-2 w-16 rounded-full bg-slate-200" />}
    </div>
  )
}
