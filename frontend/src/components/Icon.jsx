const paths = {
  back: 'M20 12H4m7-7-7 7 7 7',
  down: 'M12 4v16m-7-7 7 7 7-7',
  next: 'M4 12h16m-7-7 7 7-7 7',
  chevron: 'm9 6 6 6-6 6',
  people: 'M15 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M8.5 3a4 4 0 1 0 0 8 4 4 0 1 0 0-8ZM16 3.5a4 4 0 0 1 0 7.5M18 15.3a4 4 0 0 1 4 4V21',
  search: 'M10.5 3a7.5 7.5 0 1 0 0 15 7.5 7.5 0 1 0 0-15ZM16 16l5 5',
  logout: 'M10 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h5m6-14 5 5-5 5m-7-5h12',
  chat: 'M9 20H4l1.6-4A9 9 0 1 1 12 21q-1.5 0-3-1ZM8 10h8m-8 4h5',
  send: 'm21.5 2.5-7 19-3.6-8.4-8.4-3.6 19-7Zm0 0L11 13',
  check: 'm5 12 4 4L19 6',
  checks: 'm1 12 4 4L15 6m-5 8 2 2L22 6',
  trash: 'M3 6h18M9 6V3h6v3M5 6l1 13a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2l1-13m-9 4v7m4-7v7'
}

export default function Icon({ name, size = 18, className }) {
  return (
    <svg aria-hidden="true" className={className} width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d={paths[name]} />
    </svg>
  )
}
