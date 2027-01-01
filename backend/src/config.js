export function readConfig(env) {
  const port = Number(env.PORT ?? 5000)
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error('PORT must be an integer between 1 and 65535.')
  }

  const nodeEnv = env.NODE_ENV ?? 'development'
  if (!['development', 'test', 'production'].includes(nodeEnv)) {
    throw new Error('NODE_ENV must be development, test, or production.')
  }

  const clientOrigin = env.CLIENT_ORIGIN?.trim()
  const originUrl = URL.parse(clientOrigin ?? '')
  if (!originUrl || !['http:', 'https:'].includes(originUrl.protocol) || originUrl.origin !== clientOrigin) {
    throw new Error('CLIENT_ORIGIN must be an HTTP or HTTPS origin without a trailing slash.')
  }

  const mongoUri = env.MONGODB_URI?.trim()
  if (!mongoUri || !/^mongodb(?:\+srv)?:\/\//.test(mongoUri)) {
    throw new Error('MONGODB_URI must start with mongodb:// or mongodb+srv://.')
  }

  if (!env.JWT_SECRET?.trim()) {
    throw new Error('JWT_SECRET is required. Set a generated secret in the backend environment.')
  }

  return { port, clientOrigin, mongoUri }
}