import { spawn } from 'node:child_process'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { randomUUID } from 'node:crypto'
import WebSocket from 'ws'
import { createPreview } from '../server/vercel.js'
import { protectLogin } from '../client/password.js'

const database = process.env.TEST_DATABASE_URL
if (!database || !['127.0.0.1', 'localhost'].includes(new URL(database).hostname))
  throw Error('Use TEST_DATABASE_URL with an isolated, local test Postgres instance')
const env = {
  DATABASE_URL: database,
  DATABASE_URL_UNPOOLED: database,
  BALL_INTERVAL_MS: '250',
  ADMIN_PASSWORD: randomUUID(),
}
const servers = [],
  urls = [],
  sockets = []
const fields = {
  email: randomUUID() + '@example.test',
  password: randomUUID(),
  name: 'Match tester',
}
const call = async (i, path, data, token, status = 200) => {
  const response = await fetch(urls[i] + '/api/' + path, {
    method: data ? 'POST' : 'GET',
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: 'Bearer ' + token } : {}),
    },
    body: data ? JSON.stringify(data) : undefined,
    signal: AbortSignal.timeout(12000),
  })
  const json = await response.json()
  assert.equal(response.status, status, path + ' ' + (json.error || response.status))
  return json
}
const path = 'matches/demo'
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const wait = async (test, ms = 12000) => {
  const until = Date.now() + ms
  while (!test()) {
    if (Date.now() >= until) throw Error('Timed out waiting for live events')
    await sleep(35)
  }
}
async function boot(i) {
  const server = await createPreview(env)
  servers[i] = server
  server.server.listen(0, '127.0.0.1')
  await once(server.server, 'listening')
  urls[i] = 'http://127.0.0.1:' + server.server.address().port
}
try {
  await Promise.all([boot(0), boot(1)])
  const key = await call(0, 'auth/key')
  const signup = await call(1, 'auth/signup', await protectLogin(fields, 'signup', key), null, 201)
  const result = await call(
    0,
    'auth/login',
    await protectLogin(fields, 'login', await call(1, 'auth/key')),
  )
  assert.equal(signup.user.id, result.user.id)
  const { token } = result
  assert.equal((await call(1, 'auth/me', null, token)).email, fields.email)
  const delays = await Promise.all(
    Array.from({ length: 10 }, (_, i) => servers[i % 2].repo.chatDelay(-signup.user.id)),
  )
  assert.equal(delays.filter((d) => d === 0).length, 5)
  assert(delays.every((d) => d >= 0 && d <= 10))
  const now = Date.now()
  const slots = await Promise.all(
    Array.from({ length: 12 }, (_, i) => servers[i % 2].repo.reserveModel('ask', now, 48, 0)),
  )
  assert(slots.filter(Boolean).length <= 6)
  assert.equal(await servers[0].repo.reserveModel('ask', now, 48, 0), false)
  const admin = await call(0, 'auth/login', {
    email: 'admin@krikbuzz.live',
    password: env.ADMIN_PASSWORD,
  })
  // Concurrent room creation must share accounts but isolate event journals and scores.
  const leagueIds = ['ipl', 'bbl', 'world-cup', 'asia-cup', 't20i']
  const matches = await Promise.all(leagueIds.map((id, i) => call(i % 2, 'matches/' + id)))
  for (const [i, id] of leagueIds.entries()) {
    const game = matches[i]
    assert.equal(game.fixture.id, id)
    const base = 'matches/' + id
    const peer = await call(1 - (i % 2), base + '?include=balls')
    assert.deepEqual(peer.fixture, game.fixture)
    assert(peer.balls.every((b) => b.match_id === id))
  }
  const before = await call(0, 'matches/ipl')
  const archived = await call(1, 'matches/ipl/simulate', { action: 'reset' }, admin.token)
  assert.equal(archived.game, before.game + 1)
  const past = await call(0, 'matches/ipl/games/' + before.game)
  assert.deepEqual(past.fixture, before.fixture)
  assert.equal((await call(0, 'archive?competition=ipl'))[0].game, before.game)
  assert.equal((await call(1, 'matches')).length, 6)
  assert.equal((await call(1, 'matches/ipl/standings')).table.length, 10)
  assert.equal((await call(1, 'matches/bbl')).game, matches[1].game)
  const control = async (action) => call(1, path + '/simulate', { action }, admin.token)
  await control('reset')
  await control('pause')
  const head = await call(0, path)
  const guess = { innings: 1, over: 0, bucket: '6-10' }
  await call(0, path + '/predictions', guess, token, 201)
  await call(1, path + '/predictions', guess, token, 409)
  const groups = Array.from({ length: 50 }, () => ({ balls: [], events: [], ready: false }))
  let worst = 0
  for (const [i, group] of groups.entries()) {
    const ws = new WebSocket(
      urls[i % 2].replace('http', 'ws') + '/ws?matchId=demo&since=' + head.seq,
      { perMessageDeflate: i % 4 < 2 },
    )
    sockets.push(ws)
    ws.on('open', () => ws.send(JSON.stringify({ type: 'auth', token })))
    ws.on('message', (raw) => {
      const e = JSON.parse(raw)
      if (e.type === 'scoreboard' && e.caughtUp !== undefined) group.ready = true
      if (e.type === 'ball') {
        group.balls.push(e.seq)
        worst = Math.max(worst, Date.now() - e.ts)
      }
      group.events.push(e.type)
    })
  }
  await wait(() => groups.every((g) => g.ready))
  await sleep(200)
  for (const i of [0, 1]) assert.equal((await call(i, 'metrics')).pushListener, true)
  for (const [i, ws] of sockets.entries())
    assert.equal(ws.extensions.includes('permessage-deflate'), i % 4 < 2)
  const msg = await call(1, path + '/chat', { text: 'What a hit!' }, token, 201)
  assert.equal((await call(0, path + '/chat')).at(-1).id, msg.id)
  await control('start')
  await wait(() =>
    groups.every(
      (g) =>
        g.balls.length >= 10 && g.events.includes('prediction_result') && g.events.includes('chat'),
    ),
  )
  for (const g of groups)
    assert.deepEqual(
      g.balls.slice(0, 10),
      Array.from({ length: 10 }, (_, i) => head.seq + 1 + i),
    )
  for (const g of groups) assert.equal(g.events.filter((e) => e === 'chat').length, 1)
  assert(worst < 1000)
  assert.equal((await call(1, path + '/predictions', null, token))[0].scored, 1)
  assert((await call(0, path + '/ask', { question: 'Who is the top scorer?' })).answer)
  assert.equal((await call(0, path + '/balls?since=' + head.seq)).balls[0].seq, head.seq + 1)
  const sample = await call(0, path + '?include=balls&since=' + (head.seq + 6))
  assert.equal(sample.balls[0].seq, head.seq + 7)
  assert.equal(sample.balls.at(-1).seq, sample.seq)
  await call(0, path + '/leaderboard')
  await call(1, path + '/poll?innings=1&over=0')
  if (process.env.CHECK_LEAGUES === '1') {
    const check = spawn(process.execPath, ['scripts/leagues-load.js'], {
      env: { ...process.env, BASE_URL: urls[0] },
      stdio: 'inherit',
      windowsHide: true,
    })
    const [code] = await once(check, 'exit')
    assert.equal(code, 0, 'Concurrent league timing failed')
  }
  for (const ws of sockets) ws.terminate()
  await Promise.all(servers.map((s) => s.close()))
  await boot(0)
  assert.equal((await call(0, 'auth/me', null, token)).id, result.user.id)
  assert((await call(0, path)).seq >= head.seq + 10)
  await call(0, path + '/simulate', { action: 'reset' }, admin.token)
  const [game] = await call(0, path + '/games')
  assert.equal(game.innings, 1)
  assert.equal(game.delWickets, 0)
  assert(Number.isInteger(game.mumWickets))
  console.log({
    connections: groups.length,
    deliveries: 500,
    worstMs: worst,
    crossInstanceAuth: true,
    restart: true,
  })
} finally {
  for (const ws of sockets) ws.terminate()
  await Promise.all(servers.map((s) => s.close()))
}
