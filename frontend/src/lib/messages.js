export function messageKey(message) {
  return message.senderId + ':' + message.clientMessageId
}

export function compareMessages(a, b) {
  return a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id)
}

export function historyPath(conversationId, { before, pendingDelivery } = {}) {
  const query = new URLSearchParams()
  if (before) query.set('before', before)
  if (pendingDelivery) query.set('pendingDelivery', 'true')
  const suffix = query.toString()
  return '/api/conversations/' + encodeURIComponent(conversationId) + '/messages' + (suffix ? '?' + suffix : '')
}

export function mergeMessages(current, incoming) {
  const byKey = new Map(current.map(message => [messageKey(message), message]))
  for (const message of incoming) {
    const key = messageKey(message)
    const existing = byKey.get(key)
    if (!existing || existing.sendState || !message.sendState) {
      byKey.set(key, {
        ...message,
        deliveredAt: existing?.deliveredAt ?? message.deliveredAt,
        readAt: existing?.readAt ?? message.readAt
      })
    }
  }
  return [...byKey.values()].sort(compareMessages)
}
