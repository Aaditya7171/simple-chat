export async function requestJson(path, options) {
  const response = await fetch(path, options)
  const data = await response.json().catch(() => null)

  if (!response.ok || data?.ok !== true) {
    const error = new Error(data?.error?.message ?? 'The request failed.')
    error.status = response.status
    error.code = data?.error?.code
    throw error
  }

  return data
}

export function postJson(path, body, { signal } = {}) {
  return requestJson(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal
  })
}
