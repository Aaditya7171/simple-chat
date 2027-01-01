const secondsPerUnit = { s: 1, m: 60, h: 3600, d: 86400 }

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

  const jwtSecret = env.JWT_SECRET
  if (!jwtSecret?.trim()) {
    throw new Error('JWT_SECRET is required. Set a generated secret in the backend environment.')
  }

  const duration = /^([1-9]\d*)([smhd])?$/.exec(env.JWT_EXPIRES_IN ?? '1d')
  if (!duration) {
    throw new Error('JWT_EXPIRES_IN must be positive seconds or a duration such as 30m or 1d.')
  }
  const sessionSeconds = Number(duration[1]) * secondsPerUnit[duration[2] ?? 's']
  if (!Number.isSafeInteger(sessionSeconds * 1000)) {
    throw new Error('JWT_EXPIRES_IN is too large.')
  }

  const bcryptRounds = Number(env.BCRYPT_SALT_ROUNDS ?? 12)
  if (!Number.isInteger(bcryptRounds) || bcryptRounds < 10 || bcryptRounds > 15) {
    throw new Error('BCRYPT_SALT_ROUNDS must be an integer from 10 through 15.')
  }

  return { port, clientOrigin, mongoUri, nodeEnv, jwtSecret, sessionSeconds, bcryptRounds }
}
