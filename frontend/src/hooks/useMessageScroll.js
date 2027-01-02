import { useCallback, useLayoutEffect, useRef, useState } from 'react'
import { compareMessages } from '../lib/messages.js'

export function useMessageScroll(messages, userId) {
  const paneRef = useRef(null)
  const paneSize = useRef(null)
  const anchor = useRef(null)
  const newest = useRef(null)
  const following = useRef(true)
  const [awayFrom, setAwayFrom] = useState(null)

  const trackPosition = useCallback(() => {
    const pane = paneRef.current
    const size = paneSize.current
    if (!size || size.width !== pane.clientWidth || size.height !== pane.clientHeight) return
    const nearBottom = pane.scrollHeight - pane.scrollTop - pane.clientHeight <= 48
    if (nearBottom === following.current) return
    following.current = nearBottom
    setAwayFrom(nearBottom ? null : newest.current)
  }, [])

  const preservePosition = useCallback(() => {
    if (following.current) return
    const row = paneRef.current.querySelector('[data-message]')
    if (row) anchor.current = { row, top: row.getBoundingClientRect().top }
  }, [])

  useLayoutEffect(() => {
    const pane = paneRef.current
    const saved = anchor.current
    anchor.current = null
    const last = messages.at(-1)
    newest.current = last ? { id: last.id, createdAt: last.createdAt } : null
    if (following.current) {
      pane.scrollTop = pane.scrollHeight
    } else if (saved?.row.isConnected) {
      pane.scrollTop += saved.row.getBoundingClientRect().top - saved.top
    }
    trackPosition()
  }, [messages, trackPosition])

  useLayoutEffect(() => {
    const pane = paneRef.current
    const observer = new ResizeObserver(() => {
      paneSize.current = { width: pane.clientWidth, height: pane.clientHeight }
      if (following.current) pane.scrollTop = pane.scrollHeight
      trackPosition()
    })
    observer.observe(pane)
    return () => observer.disconnect()
  }, [trackPosition])

  function jumpToLatest() {
    const pane = paneRef.current
    pane.scrollTop = pane.scrollHeight
    pane.focus({ preventScroll: true })
    trackPosition()
  }

  const newCount = awayFrom ? messages.filter(message =>
    message.receiverId === userId && !message.readAt && !message.deletedAt && compareMessages(message, awayFrom) > 0
  ).length : 0

  return { paneRef, trackPosition, preservePosition, jumpToLatest, showJump: Boolean(awayFrom), newCount }
}
