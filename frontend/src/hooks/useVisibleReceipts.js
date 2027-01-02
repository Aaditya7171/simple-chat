import { useEffect } from 'react'

export function useVisibleReceipts({ paneRef, messages, connected, conversationId, confirmRead }) {
  useEffect(() => {
    const pane = paneRef.current
    if (!pane || !connected) return
    const targets = pane.querySelectorAll('[data-unread-id]')
    if (!targets.length) return

    const visible = new Set()
    let active = true

    function confirmVisible() {
      if (!active || document.visibilityState !== 'visible') return
      const paneBounds = pane.getBoundingClientRect()
      const top = Math.max(paneBounds.top, 0)
      const bottom = Math.min(paneBounds.bottom, window.innerHeight)
      const ids = [...visible].filter(element => {
        const bounds = element.getBoundingClientRect()
        return bottom > top && bounds.bottom > top && bounds.top < bottom
      }).map(element => element.dataset.unreadId)
      if (ids.length) confirmRead(conversationId, ids)
    }

    const observer = new IntersectionObserver(entries => {
      for (const entry of entries) {
        if (entry.isIntersecting && entry.intersectionRatio >= 0.01) visible.add(entry.target)
        else visible.delete(entry.target)
      }
      confirmVisible()
    }, { threshold: 0.01 })

    targets.forEach(target => observer.observe(target))
    document.addEventListener('visibilitychange', confirmVisible)
    return () => {
      active = false
      observer.disconnect()
      document.removeEventListener('visibilitychange', confirmVisible)
    }
  }, [paneRef, messages, connected, conversationId, confirmRead])
}
