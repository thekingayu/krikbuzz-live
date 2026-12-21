import 'dotenv/config'
import { randomBytes } from 'node:crypto'
export const log = (event, data = {}) =>
  console.log(JSON.stringify({ time: new Date().toISOString(), event, ...data }))
export const validEmail = (s) =>
  typeof s === 'string' && s.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s)
export function settings(env = process.env) {
  const int = (k, d, min, max) => {
    const n = Number(env[k] || d)
    if (!Number.isInteger(n) || n < min || n > max)
      throw Error(k + ' must be between ' + min + ' and ' + max)
    return n
  }
  const adminEmail = (env.ADMIN_EMAIL || 'admin@krikbuzz.live').toLowerCase().trim()
  const adminPassword = env.ADMIN_PASSWORD || 'Admin@12345'
  if (!validEmail(adminEmail) || adminPassword.length < 8 || Buffer.byteLength(adminPassword) > 72)
    throw Error('Invalid admin credentials')
  if (env.JWT_SECRET && env.JWT_SECRET.length < 16)
    throw Error('Use at least 16 characters for JWT_SECRET')
  if (env.REDIS_URL && !/^rediss?:\/\//.test(env.REDIS_URL)) throw Error('Invalid REDIS_URL')
  if (!!env.VAPID_PUBLIC_KEY !== !!env.VAPID_PRIVATE_KEY)
    throw Error('Both VAPID keys are required together')
  return {
    port: int('PORT', 3000, 1, 65535),
    proxyHops: int('TRUST_PROXY_HOPS', 0, 0, 10),
    interval: int('BALL_INTERVAL_MS', 2500, 100, 3000),
    dbPath: env.DB_PATH || './data/krikbuzz.db',
    adminEmail,
    adminPassword,
    secret: env.JWT_SECRET,
    randomSecret: () => randomBytes(32).toString('hex'),
    redis: env.REDIS_URL,
    redisPrefix: env.REDIS_PREFIX || '',
    origins: env.CORS_ORIGIN?.split(',').map((x) => x.trim()),
    aiCap: int('GEMINI_DAILY_CAP', 48, 0, 100000),
    aiSpacing: int('GEMINI_COMMENTARY_SECONDS', 150, 0, 86400) * 1000,
    apiKey: env.GEMINI_API_KEY,
    model: env.GEMINI_MODEL || 'gemini-3.5-flash-lite',
    vapid: env.VAPID_PUBLIC_KEY
      ? { publicKey: env.VAPID_PUBLIC_KEY, privateKey: env.VAPID_PRIVATE_KEY }
      : null,
    contact: env.VAPID_SUBJECT || 'mailto:' + adminEmail,
  }
}
