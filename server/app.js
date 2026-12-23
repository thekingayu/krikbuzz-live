import { createNotifications } from './notifications.js'
import express from 'express'
import helmet from 'helmet'
import cors from 'cors'
import { createServer } from 'node:http'
import { resolve } from 'node:path'
import bcrypt from 'bcrypt'
import { passwordExchange } from './password.js'
import webpush from 'web-push'
import { settings, log, validEmail } from './config.js'
import { repository, fail } from './repository.js'
import { auth, requireAuth, requireRole, limit } from './auth.js'
import { createAI } from './ai.js'
import { createHub } from './hub.js'
import { simulator } from './simulator.js'
import { InMemoryPubSub, RedisPubSub } from './pubsub.js'
import { buckets } from '../shared/cricket.js'
const clean = (x) => (typeof x === 'string' ? x.trim() : '')
const integer = (n, min, max) => Number.isSafeInteger(n) && n >= min && n <= max
export async function createApp(config = settings(), auto = true) {
  const shared = config.database ? await (await import('./postgres.js')).postgres(config) : null
  const repo = shared?.repo || repository(config)
  const exchange = passwordExchange(repo)
  const app = express(),
    server = createServer(app)
  const { authenticate, session, optional } = auth(
    repo,
    config.secret || (await repo.setting('jwt', config.randomSecret)),
  )
  const hub = createHub(server, repo, authenticate, config.origins)
  const ai = createAI(config, undefined, (kind) => {
    if (auto && ['commentary', 'summary'].includes(kind) && !hub.hasViewers() && !config.redis)
      return false
    return repo.reserveModel(kind, Date.now(), config.aiCap, config.aiSpacing)
  })
  const bus =
    shared?.bus ||
    (config.redis ? new RedisPubSub(config.redis, config.redisPrefix) : new InMemoryPubSub())
  await bus.open(hub.receive)
  const vapid = config.vapid || (await repo.setting('vapid', () => webpush.generateVAPIDKeys()))
  let closed = false
  const notices = createNotifications(repo, vapid, config.contact)
  const push = notices.wicket
  const sim = shared ? shared.simulator(ai, push, hub.hasViewers) : simulator(repo, bus, ai, push)
  if (auto) {
    bus.onAcquired = () => sim.schedule(repo.lastDelivery() || Date.now())
    sim.schedule()
  }
  app.disable('x-powered-by')
  if (config.proxyHops) app.set('trust proxy', config.proxyHops)
  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: { 'connect-src': ["'self'", 'ws:', 'wss:'], 'upgrade-insecure-requests': null },
      },
      strictTransportSecurity: process.env.NODE_ENV === 'production',
    }),
  )
  if (config.origins) app.use(cors({ origin: config.origins.includes('*') ? '*' : config.origins }))
  app.use(express.json({ limit: '12kb' }))
  app.use(
    '/api',
    (req, res, next) => {
      res.set('Cache-Control', 'no-store')
      next()
    },
    optional,
  )
  const metrics = () => ({
    ...hub.metrics(),
    leader: bus.leads(),
    pushListener: !!bus.listening?.(),
    serverTime: Date.now(),
  })
  app.get('/api/health', (req, res) => res.json({ status: 'ok' }))
  app.get('/api/metrics', (req, res) => res.json(metrics()))
  app.get('/api/auth/key', limit(60, 60000), async (req, res) => res.json(await exchange.issue()))
  const loginLimit = limit(15, 60000)
  for (const action of ['signup', 'login'])
    app.post('/api/auth/' + action, loginLimit, async (req, res) => {
      const { name } = req.body || {}
      const email = clean(req.body?.email).toLowerCase()
      const password = await exchange.read(req.body, action, email)
      if (
        !validEmail(email) ||
        typeof password !== 'string' ||
        password.length < 8 ||
        Buffer.byteLength(password) > 72
      )
        fail(400, 'Use a valid email and a password of 8–72 bytes')
      if (action === 'signup') {
        if (!clean(name) || name.trim().length > 40)
          fail(400, 'Enter a display name up to 40 characters')
        const hash = await bcrypt.hash(password, 10)
        return res.status(201).json(session(await repo.register(email, name.trim(), hash)))
      }
      const u = await repo.account(email)
      const ok = await bcrypt.compare(
        password,
        u?.password_hash || (await repo.account(config.adminEmail)).password_hash,
      )
      if (!u || !ok) fail(401, 'Incorrect email or password')
      res.json(session(await repo.user(u.id)))
    })
  app.get('/api/auth/me', requireAuth, (req, res) => res.json(req.user))
  const admin = [requireAuth, requireRole('admin')]
  app.get('/api/admin', ...admin, async (req, res) =>
    res.json({ metrics: metrics(), ai: ai.stats(), moderation: await repo.moderation() }),
  )
  app.get('/api/matches', async (req, res) => {
    await repo.touch?.()
    const { id, teams, status, scoreboard: s, game, seq } = await repo.snapshot()
    const score = { runs: s.runs, wickets: s.wickets, overs: s.overs, innings: s.innings }
    res.json([{ id, teams, status, game, seq, score, scoreboard: score }])
  })
  const router = express.Router({ mergeParams: true })
  app.use(
    '/api/matches/:id',
    async (req, res, next) => {
      if (req.params.id !== 'demo') fail(404, 'Match not found')
      // Chat performs its own atomic publication. Never hold the composer
      // behind simulation or an unrelated read of the live score.
      if (!['/chat', '/voice'].includes(req.path)) await repo.touch?.()
      req.matchId = req.params.id
      next()
    },
    router,
  )
  router.get('/', async (req, res) => {
    const match = await repo.snapshot(req.matchId)
    if (req.query.include !== 'balls') return res.json(match)
    const since = Number(req.query.since ?? 0)
    if (!integer(since, 0, Number.MAX_SAFE_INTEGER)) fail(400, 'Invalid sequence')
    const after = Math.max(match.startSeq - 1, since <= match.seq ? since : 0)
    const balls =
      after >= match.seq ? [] : await repo.history(req.matchId, after, match.seq - after)
    res.json({ ...match, balls: balls.filter((b) => b.seq <= match.seq) })
  })
  router.get('/games', async (req, res) => {
    const current = (await repo.match(req.matchId)).game
    const before = Number(req.query.before ?? current)
    if (!integer(before, 1, current)) fail(400, 'Invalid game cursor')
    res.json(await repo.games(req.matchId, before))
  })
  router.get('/recent', async (req, res) => {
    const id = req.matchId,
      forGame = (await repo.match(id)).game
    const games = await Promise.all(
      [1, 2].map(async (relative) => {
        const game = await repo.previousGame(id, forGame, relative)
        return game ? { ...(await repo.replay(id, game)), relative, forGame } : null
      }),
    )
    res.json(games.filter(Boolean))
  })
  router.get('/games/:game', async (req, res) => {
    const game = Number(req.params.game)
    if (!integer(game, 1, Number.MAX_SAFE_INTEGER)) fail(400, 'Invalid game')
    res.json(await repo.replay(req.matchId, game))
  })
  async function poll(id, game, innings, over) {
    return { type: 'poll', game, innings, over, rows: await repo.votes(id, game, innings, over) }
  }
  router.get('/poll', async (req, res) => {
    const { innings, over } = req.query
    if (!integer(Number(innings), 1, 2) || !integer(Number(over), 0, 19)) fail(400, 'Invalid over')
    res.json(
      await poll(req.matchId, (await repo.match(req.matchId)).game, Number(innings), Number(over)),
    )
  })
  router.get('/balls', async (req, res) => {
    const since = Number(req.query.since ?? 0)
    if (!integer(since, 0, Number.MAX_SAFE_INTEGER)) fail(400, 'Invalid sequence')
    const rows = await repo.history(req.matchId, since, 5001)
    res.json({ balls: rows.slice(0, 5000), hasMore: rows.length > 5000 })
  })
  router.post('/predictions', requireAuth, async (req, res) => {
    const { innings, over, bucket } = req.body || {}
    if (!integer(innings, 1, 2) || !integer(over, 0, 19) || !buckets.includes(bucket))
      fail(400, 'Invalid innings, over or bucket')
    const pick = await repo.predict(req.matchId, req.user.id, { innings, over, bucket })
    await bus.publish(req.matchId, await poll(req.matchId, pick.game, innings, over))
    res.status(201).json(pick)
  })
  router.get('/predictions', requireAuth, async (req, res) =>
    res.json(await repo.mine(req.matchId, req.user.id)),
  )
  router.get('/leaderboard', async (req, res) =>
    res.json(await repo.leaderboard(req.matchId, req.user?.id)),
  )
  router.get('/chat', async (req, res) => {
    const n = Number(req.query.limit ?? 50)
    if (!integer(n, 1, 100)) fail(400, 'Choose a limit between 1 and 100')
    res.json(await repo.chat(req.matchId, n))
  })
  router.post('/chat', requireAuth, async (req, res) => {
    const text = clean(req.body?.text)
    if (!text || text.length > 400) fail(400, 'Messages must contain 1 to 400 characters')
    const delay = await repo.chatDelay(req.user.id)
    if (delay) {
      res.set('Retry-After', String(delay))
      fail(429, 'Please wait before sending more messages.')
    }
    const preview = req.query.preview === '1'
    const verdict = await ai.moderate(text, () => res.set('X-Moderation-Source', 'Gemini'))
    if (!verdict.allowed) {
      if (!preview) await repo.moderate(req.user.id, verdict.reason)
      fail(422, 'Message blocked by moderation', { reason: verdict.reason })
    }
    if (preview) return res.json({ allowed: true })
    if (repo.publishChat)
      return res.status(201).json(await repo.publishChat(req.matchId, req.user, text))
    const message = await repo.sendChat(req.matchId, req.user, text)
    await bus.publish(req.matchId, { type: 'chat', ...message })
    res.status(201).json(message)
  })
  router.post('/voice', limit(3, 60000), express.raw({ type: 'audio/wav', limit: 256044 }), async (req, res) => {
    // Only the recorder's mono 16 kHz PCM format, at most eight seconds.
    const b = req.body
    if (
      !Buffer.isBuffer(b) || b.length < 3244 || b.length % 2 ||
      b.toString('latin1', 0, 4) !== 'RIFF' || b.readUInt32LE(4) !== b.length - 8 ||
      b.toString('latin1', 8, 16) !== 'WAVEfmt ' || b.readUInt32LE(16) !== 16 ||
      b.readUInt16LE(20) !== 1 || b.readUInt16LE(22) !== 1 || b.readUInt32LE(24) !== 16000 ||
      b.readUInt32LE(28) !== 32000 || b.readUInt16LE(32) !== 2 || b.readUInt16LE(34) !== 16 ||
      b.toString('latin1', 36, 40) !== 'data' || b.readUInt32LE(40) !== b.length - 44
    ) fail(400, 'Send a short voice recording.')
    const question = await ai.transcribe(b)
    if (!question) fail(422, 'No transcript available. Try the microphone or type your question.')
    res.set('X-Transcription-Source', 'Gemini').json({ question })
  })
  router.post('/ask', limit(20, 60000), async (req, res) => {
    const q = clean(req.body?.question)
    if (!q || q.length > 240) fail(400, 'Ask a question up to 240 characters')
    const selected = req.body.game
    if (selected !== undefined && !integer(selected, 1, Number.MAX_SAFE_INTEGER))
      fail(400, 'Choose a valid match number')
    const answer = await ai.ask(repo, req.matchId, q, req.body.lang, selected, () =>
      res.set('X-Answer-Source', 'Gemini'),
    )
    res.json({ answer })
  })
  router.post('/simulate', ...admin, async (req, res) => {
    const { action, value } = req.body || {}
    if (
      !['start', 'pause', 'reset', 'speed'].includes(action) ||
      (action === 'speed' && !integer(value, 100, 3000))
    )
      fail(400, 'Choose a valid action or interval (100–3000 ms)')
    const match = await repo.simulate(req.matchId, action, value)
    await bus.publish(req.matchId, { type: 'scoreboard', match })
    if (auto) sim.schedule()
    res.json(match)
  })
  const counts = new Map()
  router.post('/reactions', limit(12, 10000), (req, res) => {
    const emoji = req.body?.emoji
    if (!['🔥', '🏏', '😱'].includes(emoji)) fail(400, 'Unknown reaction')
    counts.set(emoji, (counts.get(emoji) || 0) + 1)
    res.status(201).json({ emoji })
  })
  const reactions = setInterval(() => {
    if (counts.size) bus.publish('demo', { type: 'reactions', counts: Object.fromEntries(counts) })
    counts.clear()
  }, 350)
  app.get('/api/push/key', (req, res) => res.json({ key: vapid.publicKey }))
  app.post('/api/push', limit(6, 60000), async (req, res) => {
    const { endpoint, keys } = req.body || {}
    let u
    try {
      u = new URL(endpoint)
    } catch {
      fail(400, 'Invalid push subscription')
    }
    const supported =
      /^(fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|web\.push\.apple\.com|[a-z0-9.-]+\.notify\.windows\.com)$/
    if (
      u.protocol !== 'https:' ||
      u.port ||
      !supported.test(u.hostname) ||
      u.username ||
      u.password ||
      typeof keys?.auth !== 'string' ||
      typeof keys?.p256dh !== 'string' ||
      Buffer.from(keys.auth, 'base64url').length !== 16 ||
      Buffer.from(keys.p256dh, 'base64url').length !== 65
    )
      fail(400, 'Unsupported push subscription')
    await repo.subscribe({ endpoint, keys })
    res.status(201).json({ subscribed: true })
  })
  app.delete('/api/push', async (req, res) => {
    if (!clean(req.body?.endpoint)) fail(400, 'Missing endpoint')
    await repo.unsubscribe(req.body.endpoint)
    res.json({ subscribed: false })
  })
  app.use('/api', (req, res) => res.status(404).json({ error: 'Not found' }))
  app.use(
    express.static(resolve('dist'), {
      extensions: ['html'],
      setHeaders: (res, path) => {
        if (path.endsWith('sw.js')) res.set('Cache-Control', 'no-cache')
      },
    }),
  )
  app.get('/{*path}', (req, res) => res.sendFile(resolve('dist/index.html')))
  app.use((err, req, res, next) => {
    const status = err.status || 500
    if (status >= 500) log('request.error', { message: err.message })
    res.status(status).json({
      error:
        status >= 500
          ? 'Server error'
          : err.type === 'entity.parse.failed'
            ? 'Invalid JSON'
            : err.message,
      ...err.extra,
    })
  })
  return {
    server,
    repo,
    sim,
    ai,
    app,
    metrics,
    async close() {
      if (closed) return
      closed = true
      clearInterval(reactions)
      notices.close()
      sim.stop()
      hub.close()
      if (server.listening) await new Promise((done) => server.close(done))
      await bus.close()
      await repo.close()
    },
  }
}
