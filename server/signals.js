import pg from 'pg'
import Redis from 'ioredis'
import { channels } from '../shared/fixtures.js'

// A warm function can host viewers from every competition. Multiplex all their
// notifications over one PostgreSQL session and one optional Redis pair.
// The journal remains authoritative if either notification path goes away.
export const ballTopic = (id) =>
  (id === 'demo' ? 'kb_' : 'kb_' + id.replaceAll('-', '_') + '_') + 'live_ball'
export function signals(config, makeClient = (options) => new pg.Client(options)) {
  const receivers = new Map()
  const topics = channels.map(ballTopic)
  const redisTopic = (id) => (config.redisPrefix || 'krikbuzz:') + 'pg-commit:' + id
  const redisChannels = channels.map(redisTopic)
  let client,
    connected = false,
    retry,
    idle,
    closed = false,
    pub,
    sub

  function release() {
    clearTimeout(idle)
    clearTimeout(retry)
    const old = client
    client = null
    connected = false
    old?.end().catch(() => {})
  }
  function listen() {
    if (closed || !receivers.size || client || !config.listenerDatabase) return
    clearTimeout(retry)
    const session = makeClient({
      connectionString: config.listenerDatabase,
      connectionTimeoutMillis: 4000,
      keepAlive: true,
      keepAliveInitialDelayMillis: 1000,
    })
    client = session
    function lost() {
      if (client !== session) return
      release()
      if (!closed && receivers.size) {
        retry = setTimeout(listen, 1500)
        retry.unref()
      }
    }
    session.on('error', lost)
    session.on('end', lost)
    session.on('notification', ({ channel, payload }) => {
      if (client !== session) return
      receivers.get(channels[topics.indexOf(channel)])?.(payload)
    })
    // Only fixed, application-defined identifiers are included in LISTEN.
    session
      .connect()
      .then(() => session.query(topics.map((t) => 'LISTEN ' + t).join(';')))
      .then(() => {
        if (client !== session) return
        connected = true
        for (const notify of receivers.values()) notify()
      })
      .catch(lost)
  }
  function redis() {
    if (
      pub ||
      !config.redis ||
      !(
        config.redis.startsWith('rediss:') ||
        /^redis:\/\/(localhost|127\.0\.0\.1):/.test(config.redis)
      )
    )
      return
    pub = new Redis(config.redis, {
      maxRetriesPerRequest: 1,
      enableOfflineQueue: false,
      connectTimeout: 2500,
      retryStrategy: (n) => (n < 3 ? 1000 : null),
    })
    sub = pub.duplicate({ enableOfflineQueue: true })
    pub.on('error', () => {})
    sub.on('error', () => {})
    sub.on('message', (topic) => receivers.get(channels[redisChannels.indexOf(topic)])?.())
    sub.subscribe(...redisChannels).catch(() => {})
  }
  return {
    watch(id, notify) {
      if (closed) return
      if (notify) {
        clearTimeout(idle)
        receivers.set(id, notify)
        listen()
        redis()
      } else {
        receivers.delete(id)
        if (!receivers.size) {
          clearTimeout(idle)
          idle = setTimeout(release, 4000)
          idle.unref()
        }
      }
    },
    wake(id) {
      if (pub?.status === 'ready') pub.publish(redisTopic(id), '1').catch(() => {})
    },
    listening: () => connected,
    close() {
      closed = true
      receivers.clear()
      release()
      pub?.disconnect()
      sub?.disconnect()
    },
  }
}
