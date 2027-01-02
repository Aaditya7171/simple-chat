const colors = [
  'bg-blue-100 text-blue-800',
  'bg-violet-100 text-violet-800',
  'bg-teal-100 text-teal-800',
  'bg-rose-100 text-rose-800',
  'bg-amber-100 text-amber-900',
  'bg-sky-100 text-sky-800'
]

export default function Avatar({ name, className = 'size-11 text-sm' }) {
  const words = name.trim().split(/\s+/)
  const first = Array.from(words[0])[0] ?? ''
  const last = words.length > 1 ? Array.from(words.at(-1))[0] : ''
  let color = 0
  for (const letter of name) color = (color * 31 + letter.codePointAt(0)) % colors.length

  return (
    <span aria-hidden="true" className={'inline-grid shrink-0 place-items-center overflow-hidden rounded-full font-semibold ' + colors[color] + ' ' + className}>
      {(first + last).toUpperCase()}
    </span>
  )
}
