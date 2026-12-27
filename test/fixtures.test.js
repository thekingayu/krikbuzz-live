import { expect, it } from 'vitest'
import request from 'supertest'
import { WebSocket } from 'ws'
import { once } from 'node:events'
import { channels, competitions, fixtureFor, club } from '../shared/fixtures.js'
import { createApp } from '../server/app.js'
import { settings } from '../server/config.js'
import { refusal } from '../shared/questions.js'
import { cachedAnswer } from '../shared/offline.js'
import { makeFrames } from '../shared/insights.js'
import { historyResult } from '../shared/archive.js'
import { scoreboard, delivery } from '../server/score.js'

it('schedules every pair once in a season with representative XIs and rotating grounds', () => {
  for (const id of channels.slice(1)) {
    const n = competitions[id].codes.length,
      count = (n * (n - 1)) / 2
    const fixtures = Array.from({ length: count }, (_, i) => fixtureFor(id, i + 1))
    expect(new Set(fixtures.map((f) => [...f.teams].sort().join()))).toHaveLength(count)
    expect(new Set(fixtures.map((f) => f.venue)).size).toBeGreaterThan(2)
    for (const f of fixtures) {
      expect(f.sides.flatMap((t) => t.xi)).toHaveLength(22)
      expect(new Set(f.sides.flatMap((t) => t.xi)).size).toBe(22)
      for (const t of f.sides) {
        expect(t.xi[t.captain]).toBeTruthy()
        expect(t.xi[t.keeper]).toBeTruthy()
      }
      const next = fixtureFor(id, f.game + count)
      expect(next.season).toBe(2)
      expect(next.teams).toEqual([...f.teams].reverse())
      for (const innings of [1, 2]) {
        const score = scoreboard([], innings, f)
        const b = delivery({ fixture: f, id, seq: 0, game: f.game }, score, () => 0.5)
        expect(b.batter).toBe(f.sides[innings - 1].xi[0])
        expect(b.bowler).toBe(f.sides[2 - innings].xi[10])
        expect(makeFrames([b])[0].team).toBe(f.teams[innings - 1])
      }
    }
  }
  expect(fixtureFor('world-cup').teams).toEqual(['India', 'Australia'])
  expect(fixtureFor('asia-cup').teams).toEqual(['India', 'Pakistan'])
  expect(club('IND').xi).toContain('Virat Kohli')
  expect(club('CSK').xi).toContain('MS Dhoni')
  expect(club('SIX').xi).toContain('Steve Smith')
  expect(club('THU').xi).toContain('David Warner')
})
const setup = async () => {
  const app = await createApp({ ...settings({}), dbPath: ':memory:', interval: 1 }, false)
  app.server.listen(0, '127.0.0.1')
  await once(app.server, 'listening')
  return { app, http: request(app.server) }
}
it('shares sign-in and separates predictions, chat, live deliveries and reconnect replay', async () => {
  const { app, http } = await setup()
  const sockets = []
  try {
    const list = (await http.get('/api/matches').expect(200)).body
    expect(list.map((x) => x.id)).toEqual(channels)
    const { token } = (
      await http
        .post('/api/auth/signup')
        .send({ email: 'player@example.test', name: 'Tester', password: 'test-account' })
        .expect(201)
    ).body
    const post = (path, body) =>
      http
        .post('/api/matches/' + path)
        .set('Authorization', 'Bearer ' + token)
        .send(body)
    for (const id of ['ipl', 'bbl']) {
      const pick = { innings: 1, over: 0, bucket: '6-10' }
      await post(id + '/predictions', pick).expect(201)
      await post(id + '/predictions', pick).expect(409)
      await post(id + '/simulate', { action: 'reset' }).expect(403)
    }
    await post('ipl/chat', { text: 'Good shot!' }).expect(201)
    expect((await http.get('/api/matches/bbl/chat')).body).toEqual([])
    const ipl = await app.roomFor('ipl'),
      bbl = await app.roomFor('bbl')
    for (let i = 0; i < 4; i++) {
      ipl.sim.step(() => 0.5)
      bbl.sim.step(() => 0.5)
    }
    const ws = new WebSocket(
      'ws://127.0.0.1:' + app.server.address().port + '/ws?matchId=ipl&since=2',
    )
    sockets.push(ws)
    const seen = []
    await new Promise((resolve, reject) => {
      ws.on('error', reject)
      ws.on('message', (data) => {
        const e = JSON.parse(data)
        if (e.type === 'ball') seen.push([e.match_id, e.seq])
        if (e.type === 'scoreboard' && e.match.seq === 4) {
          bbl.sim.step(() => 0.5)
          ipl.sim.step(() => 0.5)
        }
        if (e.type === 'ball' && e.match_id === 'ipl' && e.seq === 5) resolve()
      })
    })
    expect(seen).toEqual([
      ['ipl', 3],
      ['ipl', 4],
      ['ipl', 5],
    ])
    expect(
      (await http.get('/api/matches/bbl/balls?since=3')).body.balls.every(
        (b) => b.match_id === 'bbl',
      ),
    ).toBe(true)
    await http.get('/api/archive?competition=bogus').expect(400)
  } finally {
    for (const ws of sockets) ws.terminate()
    await app.close()
  }
})
it('keeps a completed fixture and a partial scorecard distinct when the draw moves on', async () => {
  const { app, http } = await setup()
  try {
    const world = await app.roomFor('world-cup')
    const hit = () => world.sim.step(() => 0.5)
    for (let i = 0; i < 120; i++) hit()
    const wait = () => new Promise((r) => setTimeout(r, 8))
    await wait()
    for (let i = 0; i < 120; i++) hit()
    await wait()
    const second = hit().match
    expect(second.game).toBe(2)
    expect(second.teams).not.toContain('India')
    const asia = await app.roomFor('asia-cup')
    asia.sim.step(() => 0.5)
    asia.repo.simulate('asia-cup', 'reset')
    const archive = (await http.get('/api/archive')).body
    expect(archive.map((r) => r.id)).toEqual(['asia-cup', 'world-cup'])
    expect((await http.get('/api/archive?status=partial')).body.map((r) => r.id)).toEqual([
      'asia-cup',
    ])
    expect(
      (await http.get('/api/archive?competition=world-cup&season=1&status=completed')).body,
    ).toHaveLength(1)
    const { table } = (await http.get('/api/matches/world-cup/standings?season=1').expect(200)).body
    expect(table.slice(0, 2).map((t) => [t.code, t.tied, t.points])).toEqual([
      ['AUS', 1, 1],
      ['IND', 1, 1],
    ])
    await http.get('/api/matches/world-cup/standings?season=2').expect(400)
    expect(historyResult(archive[0])).toBe('Stopped early')
    const [r] = (await http.get('/api/archive?competition=world-cup')).body
    expect(historyResult(r)).toBe('Match tied')
    expect(r.scores).toEqual([
      { runs: 120, wickets: 0 },
      { runs: 120, wickets: 0 },
    ])
    const replay = (await http.get('/api/matches/world-cup/games/1')).body
    expect(replay.fixture).toEqual(fixtureFor('world-cup'))
    expect(replay.balls).toHaveLength(240)
    const ask = async (question, game) =>
      (await http.post('/api/matches/world-cup/ask').send({ question, game }).expect(200)).body
        .answer
    expect(await ask('What is the venue?', 1)).toContain('Kensington Oval')
    expect(await ask('Who is the captain of India?', 1)).toContain('Rohit Sharma')
    expect(await ask('What is the score for India?', 1)).toContain('India')
    expect(await ask('How many runs did Kohli score?', 1)).toContain('Virat Kohli')
    expect(await ask('Who is the top scorer from the previous match?')).toContain('Match 1')
    expect(await ask('How many runs did Virat Kohli score?')).toBe(refusal)
    expect(await ask('What is the score for Pakistan?', 1)).toBe(refusal)
    expect(cachedAnswer(replay, replay.balls, 'How many runs did Kohli score?')).toContain(
      'Virat Kohli',
    )
  } finally {
    await app.close()
  }
})
