export default function Avatar({ name, className = 'size-11 text-sm' }) {
  const words = name.trim().split(/\s+/)
  const first = Array.from(words[0])[0] ?? ''
  const last = words.length > 1 ? Array.from(words.at(-1))[0] : ''

  return (
    <span aria-hidden="true" className={'inline-grid shrink-0 place-items-center overflow-hidden rounded-full bg-blue-100 font-semibold text-blue-800 ' + className}>
      {(first + last).toUpperCase()}
    </span>
  )
}
