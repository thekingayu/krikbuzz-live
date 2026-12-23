import { it, expect, vi, afterEach } from 'vitest'
import { once } from 'node:events'
import { WebSocket } from 'ws'
import request from 'supertest'
import { createApp } from '../server/app.js'
import { settings } from '../server/config.js'
import { createAI, refusal, localModerate } from '../server/ai.js'
import { safeFact, safeCommentary } from '../server/grounding.js'
import { scoreboard, delivery } from '../server/score.js'
import { template } from '../shared/cricket.js'
import { repository } from '../server/repository.js'

const cfg = { ...settings({}), dbPath: ':memory:' }
const path = '/api/matches/demo'
const provider = (fn) => ({ models: { generateContent: vi.fn(fn) } })
afterEach(() => vi.useRealTimers())

it('renders grounded instant commentary for every simulator outcome, including extras', () => {
  const card = scoreboard([])
  for (const x of [0, 0.04, 0.05, 0.07, 0.1, 0.7]) {
    for (const y of [0, 0.4, 0.75, 0.823, 0.85, 0.98]) {
      for (let seq = 0; seq < 3; seq++) {
        const values = [x, y, seq / 3]
        const b = delivery({ seq, game: 1, id: 'demo' }, card, () => values.shift())
        const line = template(b)
        expect(line).not.toMatch(/BAT|BOWL|RUNS|undefined|NaN/)
        expect(safeCommentary(line, b), line).toBe(true)
        expect(template(b, true)).toBeTruthy()
      }
    }
  }
})

it('limits voice to a small PCM recording and returns editable text only', async () => {
  const svc = await createApp(cfg, false)
  const question = 'Who is the top scorer?'
  const model = provider(async () => ({ text: JSON.stringify({ question }) }))
  const transcribe = createAI(cfg, model).transcribe
  vi.spyOn(svc.ai, 'transcribe').mockImplementation(transcribe)
  const bytes = Buffer.alloc(3244)
  bytes.write('RIFF')
  bytes.writeUInt32LE(bytes.length - 8, 4)
  bytes.write('WAVEfmt ', 8)
  bytes.writeUInt32LE(16, 16)
  bytes.writeUInt16LE(1, 20)
  bytes.writeUInt16LE(1, 22)
  bytes.writeUInt32LE(16000, 24)
  bytes.writeUInt32LE(32000, 28)
  bytes.writeUInt16LE(2, 32)
  bytes.writeUInt16LE(16, 34)
  bytes.write('data', 36)
  bytes.writeUInt32LE(3200, 40)
  const post = (data) => request(svc.server).post(path + '/voice').type('audio/wav').send(data)
  try {
    await post(Buffer.alloc(256046)).expect(413)
    await post(Buffer.alloc(3244)).expect(400)
    await post(bytes).expect(200, { question })
    await post(bytes).expect(429)
    expect(model.models.generateContent).toHaveBeenCalledTimes(1)
    expect(model.models.generateContent.mock.calls[0][0].contents[0].parts[1].inlineData)
      .toEqual({ mimeType: 'audio/wav', data: bytes.toString('base64') })
  } finally {
    await svc.close()
  }
})

it('never waits longer than a normal delivery for the next innings or game', () => {
  const r = repository(cfg)
  try {
    vi.useFakeTimers()
    let last
    for (let i = 0; i < 10; i++) last = r.tick(() => 0.1)
    expect(last.match.scoreboard.wickets).toBe(10)
    vi.advanceTimersByTime(cfg.interval)
    const chase = r.tick(() => 0.5)
    expect(chase.b.ts - last.b.ts).toBeLessThanOrEqual(3000)
    expect(chase.match.scoreboard.result).toContain('Delhi')
    vi.advanceTimersByTime(cfg.interval)
    const fresh = r.tick(() => 0.5)
    expect(fresh.b.game).toBe(2)
    expect(fresh.b.seq).toBe(12)
    expect(fresh.b.ts - chase.b.ts).toBeLessThanOrEqual(3000)
    expect(r.replay('demo', 1).summaries).toHaveLength(2)
  } finally {
    r.close()
  }
})
it('preserves a free hit through a wide and consumes it on the next legal ball', () => {
  const r = repository(cfg)
  try {
    r.tick(() => 0.04)
    expect(r.tick(() => 0.01).match.scoreboard.freeHit).toBe(true)
    const protectedBall = r.tick(() => 0.1)
    expect(protectedBall.b.wicket).toBe(0)
    expect(protectedBall.match.scoreboard.freeHit).toBe(false)
    expect(r.tick(() => 0.1).b.wicket).toBe(1)
  } finally {
    r.close()
  }
})
it('rejects invented statistics, changed quantities, and unrelated commentary', async () => {
  const fact = 'Aarav Sharma scored 37 off 24.'
  expect(safeFact('Aarav Sharma scored 24 off 37.', fact)).toBe(false)
  expect(safeFact('Aarav Sharma scored 37 off 24 with five sixes.', fact)).toBe(false)
  expect(safeFact(fact, fact)).toBe(true)
  expect(safeFact('Aarav Sharma scored 37 from 24.', fact)).toBe(true)
  expect(safeFact('Aarav Sharma scored 37 off 24 with eleven sixes.', fact)).toBe(false)
  expect(safeFact('Aarav Sharma took 37 for 24.', fact)).toBe(false)
  expect(safeFact('Aarav Sharma scored 37 off 24 to win.', fact)).toBe(false)
  const b = delivery({ seq: 5, id: 'demo', game: 1 }, scoreboard([]), () => 0.2)
  expect(safeCommentary('Aarav Sharma scores six!', b)).toBe(false)
  expect(safeCommentary('Aarav Sharma gets 6 runs.', b)).toBe(false)
  expect(safeCommentary('No run for Aarav Sharma.', b)).toBe(true)
  const p = provider(async () => ({ text: 'No run for Aarav Sharma.' }))
  const ai = createAI(cfg, p)
  expect(await ai.commentary(b)).toBe('No run for Aarav Sharma.')
  const payload = JSON.parse(p.models.generateContent.mock.calls[0][0].contents)
  expect(payload).not.toHaveProperty('seq')
  expect(payload).not.toHaveProperty('ts')
})
it('isolates AI answers to stored facts, including with a slow or incorrect provider', async () => {
  const r = repository(cfg)
  try {
    r.tick(() => 0.5)
    const prompt = 'How many runs?'
    const p = provider(async () => ({ text: 'Mumbai scored 9876.' }))
    const ai = createAI(cfg, p)
    expect(await ai.ask(r, 'demo', prompt)).toContain('1/0')
    expect(p.models.generateContent.mock.calls[0][0].contents).not.toContain(prompt)
    expect(ai.stats()).toMatchObject({ requested: 1, responses: 1, rejected: 1, failed: 0 })
    expect(await ai.ask(r, 'demo', 'How old is Aarav Sharma?')).toBe(refusal)
    expect(await ai.ask(r, 'demo', 'What is the age of Aarav Sharma?')).toBe(refusal)
    expect(await ai.ask(r, 'demo', 'स्कोर क्या है?')).toContain('1 रन')
    expect(await ai.ask(r, 'demo', 'सबसे ज्यादा रन किसने बनाए?')).toContain('Aarav Sharma')
    const never = provider(() => new Promise(() => {}))
    vi.useFakeTimers()
    const fallback = createAI(cfg, never)
    const a = fallback.ask(r, 'demo', prompt)
    const m = fallback.moderate('Good cricket today')
    await vi.advanceTimersByTimeAsync(2000)
    expect((await m).allowed).toBe(true)
    await vi.advanceTimersByTimeAsync(2000)
    expect(await a).toContain('1/0')
  } finally {
    r.close()
  }
})
it('bounds quota waits and never calls the provider without a reservation', async () => {
  const r = repository(cfg)
  try {
    r.tick(() => 0.5)
    vi.useFakeTimers()
    const p = provider(async () => ({ text: 'unreserved' }))
    const ai = createAI(cfg, p, () => new Promise(() => {}))
    const answer = ai.ask(r, 'demo', 'What is the score?')
    const message = ai.moderate('Beautiful batting today')
    await vi.advanceTimersByTimeAsync(501)
    expect((await message).allowed).toBe(true)
    expect(await answer).toContain('1/0')
    const down = createAI(cfg, p, async () => { throw Error('Quota database busy') })
    expect((await down.moderate('A great shot')).allowed).toBe(true)
    expect((await down.moderate('you idiot')).allowed).toBe(false)
    expect(p.models.generateContent).not.toHaveBeenCalled()
  } finally {
    vi.useRealTimers()
    r.close()
  }
})
it('honours AI moderation and excludes known benign sport phrases', async () => {
  const p = provider(async () => ({ text: JSON.stringify({ allowed: false, reason: 'Abuse' }) }))
  const ai = createAI(cfg, p)
  expect((await ai.moderate('A model review case')).allowed).toBe(false)
  for (const text of ['kill it', 'what a hit', 'bowler got smashed'])
    expect((await ai.moderate(text)).allowed).toBe(true)
  for (const text of ['chutiye', 'f.u.c.k you', 'मर जा कमीने', 'you dumbass',
    'You are an embarrassment to your entire family and a disgrace to humanity.',
    "You're a waste of space",
  ])
    expect(localModerate(text).allowed).toBe(false)
})
it('handles concurrent duplicate picks, publishes private results and public polls, and archives resets', async () => {
  const svc = await createApp(cfg, false)
  svc.server.listen(0, '127.0.0.1')
  await once(svc.server, 'listening')
  const http = request(svc.server)
  const url = 'ws://127.0.0.1:' + svc.server.address().port + '/ws?matchId=demo&since=0'
  const sockets = [new WebSocket(url), new WebSocket(url)]
  const events = [[], []]
  sockets.forEach((ws, i) => ws.on('message', (raw) => events[i].push(JSON.parse(raw))))
  try {
    const auth = await http
      .post('/api/auth/signup')
      .send({ name: 'A', email: 'user@example.test', password: 'strong-test' })
      .expect(201)
    await vi.waitFor(() =>
      expect(events.every((a) => a.some((e) => e.type === 'scoreboard'))).toBe(true),
    )
    sockets[0].send(JSON.stringify({ type: 'auth', token: auth.body.token }))
    const submit = () =>
      http
        .post(path + '/predictions')
        .set('Authorization', 'Bearer ' + auth.body.token)
        .send({ innings: 1, over: 0, bucket: '6-10' })
    const replies = await Promise.all([submit(), submit(), submit()])
    expect(replies.map((r) => r.status).sort()).toEqual([201, 409, 409])
    const poll = (await http.get(path + '/poll?innings=1&over=0').expect(200)).body
    expect(poll.rows).toEqual([{ bucket: '6-10', votes: 1 }])
    for (let i = 0; i < 6; i++) svc.sim.step(() => 0.5)
    await vi.waitFor(() =>
      expect(events.every((a) => a.some((e) => e.type === 'leaderboard'))).toBe(true),
    )
    expect(events[0].filter((e) => e.type === 'prediction_result')).toHaveLength(1)
    expect(events[1].some((e) => e.type === 'prediction_result')).toBe(false)
    expect(events[1].find((e) => e.type === 'poll')).toEqual(poll)
    expect(events[1].find((e) => e.type === 'leaderboard').rows[0].points).toBe(10)
    svc.repo.simulate('demo', 'reset')
    const games = (await http.get(path + '/games').expect(200)).body
    expect(games[0].mumbai).toBe(6)
    const archive = (await http.get(path + '/games/1').expect(200)).body
    expect(archive.balls.map((b) => b.seq)).toEqual([1, 2, 3, 4, 5, 6])
    expect(archive.scoreboard.runs).toBe(6)
    await http.get(path + '/games/88').expect(404)
  } finally {
    sockets.forEach((ws) => ws.terminate())
    await svc.close()
  }
})
