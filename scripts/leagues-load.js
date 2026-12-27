// Read-only mixed-room check. Measure only after all fans have completed replay.
// Setup retries are reported separately. Never replace a client in the timed window.
import WebSocket from 'ws'
import assert from 'node:assert/strict'
import { setTimeout as delay } from 'node:timers/promises'
import { channels } from '../shared/fixtures.js'

const base = process.env.BASE_URL || 'http://127.0.0.1:3000'
const clients = 50,
  sample = 8,
  compact = process.env.COMPACT === '1'
const now = () => performance.timeOrigin + performance.now()
async function get(path) {
  const r = await fetch(base + '/api/' + path, { signal: AbortSignal.timeout(15000) })
  assert(r.ok, path + ' returned ' + r.status)
  return r.json()
}
let min = -Infinity,
  max = Infinity
for (let i = 0; i < 6; i++) {
  const start = now()
  const { serverTime } = await get('metrics')
  min = Math.max(min, serverTime - now() - 1)
  max = Math.min(max, serverTime - start + 1)
}
assert(min <= max, 'Inconsistent server clock')
const rooms = await Promise.all(
  channels.map(async (id) => {
    const { seq } = await get('matches/' + id)
    assert(Number.isSafeInteger(seq))
    return {
      id,
      seq,
      last: Array(clients).fill(seq),
      first: 0,
      balls: new Map(),
      times: [],
      dispatch: 0,
      wire: 0,
    }
  }),
)
const sockets = new Set()
const expected = clients * rooms.length
let retries = 0,
  ready = 0,
  done = false,
  started = false,
  fail,
  complete
const result = new Promise((resolve, reject) => {
  complete = resolve
  fail = reject
})
const timeout = setTimeout(() => fail(Error('Timed out after 80 seconds')), 80000)
function connect(room, i, attempt = 0) {
  if (done) return
  const label = room.id + ' #' + i
  const url =
    base.replace(/^http/, 'ws') +
    '/ws?matchId=' +
    room.id +
    '&since=' +
    room.seq +
    (compact ? '&compact=1' : '')
  const ws = new WebSocket(url, { handshakeTimeout: 10000 })
  sockets.add(ws)
  let acknowledged = false
  ws.on('error', (e) => console.error(label, e.code || e.message))
  ws.on('close', (code) => {
    sockets.delete(ws)
    if (done) return
    if (!acknowledged && !started && attempt < 2) {
      retries++
      room.last[i] = room.seq
      setTimeout(() => connect(room, i, attempt + 1), 300)
    } else fail(Error(label + ' closed ' + code))
  })
  ws.on('message', (raw) => {
    const arrival = now()
    try {
      const m = JSON.parse(raw)
      if (m.type === 'scoreboard' && m.caughtUp !== undefined) {
        assert.equal(m.match.id, room.id)
        assert(!acknowledged)
        acknowledged = true
        if (++ready === expected) {
          assert.equal(sockets.size, expected)
          assert([...sockets].every((s) => s.readyState === WebSocket.OPEN))
          for (const g of rooms) g.first = Math.max(...g.last) + 1
          started = true
          console.error('All ' + expected + ' connections ready. Setup retries: ' + retries)
        }
      }
      if (m.type !== 'ball') return
      assert.equal(m.match_id, room.id)
      assert.equal(m.seq, ++room.last[i], 'Missing or duplicate ball')
      if (!started || m.seq < room.first || m.seq >= room.first + sample) return
      const identity = [
        m.game,
        m.innings,
        m.ts,
        m.batter,
        m.bowler,
        m.total_runs,
        m.wicket,
        m.score,
      ].join('|')
      if (!room.balls.has(m.seq)) room.balls.set(m.seq, { identity, ts: m.ts })
      assert.equal(room.balls.get(m.seq).identity, identity, 'Ball differs across clients')
      const elapsed = Math.ceil(arrival + max - m.ts)
      assert(Number.isSafeInteger(elapsed) && elapsed >= 0)
      if (Number.isSafeInteger(m.dispatchedAt)) {
        room.dispatch = Math.max(room.dispatch, m.dispatchedAt - m.ts)
        room.wire = Math.max(room.wire, Math.ceil(arrival + max - m.dispatchedAt))
      }
      room.times.push(elapsed)
      if (rooms.every((g) => g.times.length === clients * sample)) complete()
    } catch (e) {
      fail(Error(label + ' ' + e.message))
    }
  })
}
async function open() {
  for (let i = 0; i < clients && !done; i++) {
    for (const room of rooms) connect(room, i)
    await delay(200)
  }
}
open().catch(fail)
try {
  await result
} catch (e) {
  console.error(e.message)
  process.exitCode = 1
} finally {
  done = true
  clearTimeout(timeout)
  for (const ws of sockets) ws.terminate()
}
const measurements = rooms.map((g) => {
  const sorted = g.times.sort((a, b) => a - b)
  const stamps = [...g.balls.values()].map((b) => b.ts)
  const maxGap = Math.max(0, ...stamps.slice(1).map((t, i) => t - stamps[i]))
  const missed = g.first ? g.last.filter((seq) => seq < g.first + sample - 1).length : clients
  const under = sorted.filter((t) => t < 1000).length
  if (under !== sample * clients || maxGap > 3000 || missed) process.exitCode = 1
  return {
    id: g.id,
    first: g.first,
    received: sorted.length,
    under,
    missed,
    p95: sorted[Math.ceil(sorted.length * 0.95) - 1],
    max: sorted.at(-1),
    dispatch: g.dispatch,
    wire: g.wire,
    maxGap,
  }
})
console.log(
  JSON.stringify({
    compact,
    clientsPerRoom: clients,
    sample,
    ready,
    retries,
    clock: [Math.floor(min), Math.ceil(max)],
    measurements,
  }),
)
