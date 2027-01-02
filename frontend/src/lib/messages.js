export function messageKey(message) {
  return message.senderId + ':' + message.clientMessageId
}

export function mergeMessages(current, incoming) {
  const byKey = new Map(current.map(message => [messageKey(message), message]))
  for (const message of incoming) {
    const key = messageKey(message)
    const existing = byKey.get(key)
    if (!existing || existing.sendState || !message.sendState) {
      byKey.set(key, message)
    }
  }
  return [...byKey.values()].sort((a, b) =>
    a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id)
  )
}
