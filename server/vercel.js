import { randomBytes } from 'node:crypto'
import { createApp } from './app.js'
import { settings } from './config.js'

// The original path is normally preserved. Some routing adapters expose the
// rewritten function path instead. Normalize that case before Express or ws.
function restoreRoute(req, socket) {
  if (!req.url.startsWith('/api/runtime')) return
  const url = new URL(req.url, 'http://localhost')
  if (url.pathname !== '/api/runtime') return
  const route = url.searchParams.get('__route')
  url.searchParams.delete('__route')
  url.pathname = socket ? '/ws' : '/api/' + (route || '')
  req.url = url.pathname + url.search
}

export async function createPreview(env = process.env) {
  const password = env.ADMIN_PASSWORD
  // The migrated store uses Vercel's LIVE prefix. Keep LISTEN and all writes
  // on the same database even while the original integration is connected.
  const live = env.LIVE_DATABASE_URL || env.LIVE_POSTGRES_URL
  const database = live || env.DATABASE_URL || env.POSTGRES_URL
  if (env.VERCEL_ENV === 'production' && !database)
    throw Error('Production requires shared Postgres')
  const config = settings({
    ...env,
    // Only isolated development previews may use a temporary database.
    DB_PATH: ':memory:',
    REDIS_URL: database ? env.REDIS_URL : undefined,
    JWT_SECRET: database ? env.JWT_SECRET : undefined,
    TRUST_PROXY_HOPS: '1',
    ADMIN_PASSWORD:
      password && password !== 'Admin@12345' ? password : randomBytes(32).toString('hex'),
  })
  config.database = database
  config.listenerDatabase = live
    ? env.LIVE_DATABASE_URL_UNPOOLED || env.LIVE_POSTGRES_URL_NON_POOLING
    : database && (env.DATABASE_URL_UNPOOLED || env.POSTGRES_URL_NON_POOLING)
  config.explicitAdmin = Boolean(password && password !== 'Admin@12345')
  const runtime = await createApp(config)
  runtime.server.prependListener('request', (req) => restoreRoute(req, false))
  runtime.server.prependListener('upgrade', (req) => restoreRoute(req, true))
  return runtime
}
