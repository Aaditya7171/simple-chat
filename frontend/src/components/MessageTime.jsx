const clock = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' })
const calendar = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' })

export default function MessageTime({ value, compact = false }) {
  const date = new Date(value)
  const showDate = compact && date.toDateString() !== new Date().toDateString()

  return (
    <time className="shrink-0 text-xs" dateTime={value} title={date.toLocaleString()}>
      {showDate ? calendar.format(date) : clock.format(date)}
    </time>
  )
}
