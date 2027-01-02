const clock = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' })
const calendar = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' })

export default function MessageTime({ value, compact = false }) {
  const date = new Date(value)
  const today = date.toDateString() === new Date().toDateString()

  return (
    <time className="shrink-0 text-xs" dateTime={value} title={date.toLocaleString()}>
      {!today && calendar.format(date)}
      {!today && !compact && ', '}
      {(today || !compact) && clock.format(date)}
    </time>
  )
}
