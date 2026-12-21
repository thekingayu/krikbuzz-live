import { it, expect, vi, afterEach } from 'vitest'
import { randomBytes } from 'node:crypto'
import webpush from 'web-push'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import request from 'supertest'
import { settings } from '../server/config.js'
import { createApp } from '../server/app.js'
import { createAI, refusal } from '../server/ai.js'
import { repository } from '../server/repository.js'
import { cachedAnswer } from '../shared/offline.js'
import { makeFrames, duel, callout } from '../shared/insights.js'
const config = { ...settings({}), dbPath: ':memory:' }
afterEach(() => vi.restoreAllMocks())
it('keeps development IP limits local and separates clients behind the Compose proxy', async () => {
  expect(config.proxyHops).toBe(0)
  expect(() => settings({ TRUST_PROXY_HOPS: '-1' })).toThrow()
  const svc = await createApp({ ...config, proxyHops: 1 }, false)
  try {
    const api = request(svc.server)
    const attempt = (ip) => api.post('/api/auth/login').set('X-Forwarded-For', ip).send({})
    for (let i = 0; i < 15; i++) await attempt('192.0.2.1').expect(400)
    await attempt('192.0.2.1').expect(429)
    await attempt('192.0.2.2').expect(400)
  } finally {
    await svc.close()
  }
})
it('uses the same innings for bilingual and offline questions during a chase', async () => {
  const repo = repository(config)
  try {
    vi.useFakeTimers()
    repo.tick(() => 0.98)
    for (let i = 0; i < 10; i++) repo.tick(() => 0.1)
    vi.advanceTimersByTime(config.interval)
    repo.tick(() => 0.5)
    const m = repo.snapshot(),
      balls = repo.history('demo'),
      ai = createAI(config)
    expect(m.scoreboard.innings).toBe(2)
    for (const question of [
      'Who is the top scorer in both innings?',
      'Who is the top scorer of the match?',
      'Top scorer in first innings?',
    ]) {
      const answer = await ai.ask(repo, 'demo', question, 'hi-IN')
      expect(answer).toContain('Aarav Sharma')
      expect(answer).toEqual(cachedAnswer(m, balls, question, 'hi-IN'))
    }
    expect(await ai.ask(repo, 'demo', 'Who is the top scorer?')).toContain('Arjun Mehra')
    for (const question of [
      'Who will score in the next over?',
      'Aarav Sharma birthday?',
      'What is Aarav Sharma’s fastest ball speed?',
    ]) {
      expect(await ai.ask(repo, 'demo', question)).toBe(refusal)
    }
  } finally {
    vi.useRealTimers()
    repo.close()
  }
})
it('keeps offline facts consistent with database answers, including overs, extras and Hindi', async () => {
  const repo = repository(config)
  try {
    for (const n of [0.01, 0.04, 0.2, 0.9, 0.97, 0.5, 0.2, 0.2, 0.9]) repo.tick(() => n)
    const s = repo.snapshot(),
      balls = repo.history('demo')
    const ai = createAI(config)
    for (const q of [
      'What is the current score?',
      'How many extras?',
      'How many dot balls?',
      'Sixes in over 1?',
      'Runs in over 1?',
      'Score after 1 over?',
      'Powerplay score?',
      'Who hit the most sixes?',
      'last wicket',
      'Who is on strike?',
      'Last six balls',
      'स्कोर क्या है?',
      'साझेदारी कितनी है?',
    ]) {
      const actual = await ai.ask(repo, 'demo', q)
      expect(actual, q).not.toBe(refusal)
      expect(cachedAnswer(s, balls, q, 'en-IN'), q).toBe(actual)
    }
    expect(cachedAnswer(s, balls, 'How many runs did Sachin score?')).toBe(refusal)
    expect(cachedAnswer(s, balls, 'How many sixes in over 19?')).toBe(refusal)
    expect(cachedAnswer(s, balls, 'Score after 12 overs?')).toBe(refusal)
    expect(cachedAnswer(s, balls, 'How many extras?')).toContain('2 extras')
  } finally {
    repo.close()
  }
})
it('reconstructs saved scores, counts balls faced and splits duel results by player', () => {
  const repo = repository(config)
  try {
    for (const n of [0.01, 0.04, 0.2, 0.9, 0.97, 0.5, 0.2]) repo.tick(() => n)
    const frames = makeFrames(repo.history('demo'))
    expect(frames[0]).toMatchObject({ score: '1/0', overs: '0.0' })
    expect(frames[1]).toMatchObject({ score: '2/0', overs: '0.0' })
    const player = duel(frames, frames[0].batter, frames[0].bowler)
    expect(player).toMatchObject({
      runs: 11,
      faced: 5,
      fours: 1,
      sixes: 1,
      dots: 1,
      strikeRate: '220.0',
    })
    expect(makeFrames([...frames, { ...frames[0], innings: 2 }]).at(-1).score).toBe('1/0')
  } finally {
    repo.close()
  }
})
it('selects the right hands-free announcements and suppresses ordinary balls in highlights', () => {
  const b = { batter: 'Aarav Sharma', bowler: 'Aman Ali', runs_bat: 1, legal: 1, ball_in_over: 2 }
  expect(callout(b, 'highlights', 'en-IN')).toBe('')
  expect(callout({ ...b, runs_bat: 6 }, 'highlights', 'hi-IN')).toContain('छक्का')
  expect(callout({ ...b, wicket: 1, dismissed: b.batter }, 'highlights', 'en-IN')).toContain('is out')
  expect(callout({ ...b, ball_in_over: 6, legal: 0 }, 'overs', 'en-IN')).toBe('')
  expect(
    callout({ ...b, over: 0, team: 'Mumbai', ball_in_over: 6, score: '11/2' }, 'overs', 'en-IN'),
  ).toContain('11 for 2')
})
it('encrypts a real Web Push payload on a wicket and removes expired subscriptions without sending external requests', async () => {
  const svc = await createApp(config, false)
  const subscription = {
    endpoint: 'https://fcm.googleapis.com/fcm/send/test-only',
    keys: { auth: randomBytes(16).toString('base64url'), p256dh: webpush.generateVAPIDKeys().publicKey },
  }
  let details
  const send = vi.spyOn(webpush, 'sendNotification').mockImplementation(async (s, p, o) => {
    details = webpush.generateRequestDetails(s, p, o)
    throw Object.assign(Error('Expired'), { statusCode: 410 })
  })
  try {
    const http = request(svc.server)
    await http.post('/api/push').send(subscription).expect(201)
    await http.post('/api/push').send(subscription).expect(201)
    expect(svc.repo.subscriptions()).toHaveLength(1)
    svc.sim.step(() => 0.1)
    await vi.waitFor(() => expect(send).toHaveBeenCalledTimes(1))
    expect(details.method).toBe('POST')
    expect(details.body.byteLength).toBeGreaterThan(40)
    expect(JSON.parse(send.mock.calls[0][1]).text).toContain('is out')
    await vi.waitFor(() => expect(svc.repo.subscriptions()).toHaveLength(0))
    await http.post('/api/push').send(subscription).expect(201)
    await http.delete('/api/push').send({ endpoint: subscription.endpoint }).expect(200)
    expect(svc.repo.subscriptions()).toHaveLength(0)
  } finally {
    await svc.close()
  }
})
it('runs the actual service worker push and notification-click handlers', async () => {
  const handlers = {},
    showNotification = vi.fn(),
    focus = vi.fn(),
    close = vi.fn()
  const self = {
    addEventListener: (name, fn) => (handlers[name] = fn),
    registration: { showNotification },
  }
  runInNewContext(readFileSync(new URL('../client/public/sw.js', import.meta.url), 'utf8'), {
    self,
    clients: { matchAll: async () => [{ focus }], openWindow: vi.fn() },
  })
  let pending
  handlers.push({
    data: { json: () => ({ text: 'Aarav is out', seq: 42 }) },
    waitUntil: (p) => (pending = p),
  })
  await pending
  expect(showNotification.mock.calls[0][1]).toMatchObject({ tag: 'wicket-42', body: 'Aarav is out' })
  handlers.notificationclick({ notification: { close }, waitUntil: (p) => (pending = p) })
  await pending
  expect(focus).toHaveBeenCalledOnce()
  expect(close).toHaveBeenCalledOnce()
})
