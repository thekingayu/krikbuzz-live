import WebSocket from 'ws'
import assert from 'node:assert/strict'
const port = process.env.PORT || 3000
const base = process.env.BASE_URL || 'http://127.0.0.1:' + port
const matchId = encodeURIComponent(process.env.MATCH_ID || 'demo')
const clients = Number(process.env.CLIENTS || 50)
const sample = Number(process.env.BALLS || 8)
const ramp = Number(process.env.CONNECT_INTERVAL_MS || 0)
const compact = process.env.COMPACT === '1'
assert.ok(Number.isSafeInteger(clients) && clients > 0)
assert.ok(Number.isSafeInteger(sample) && sample > 0)
assert.ok(Number.isSafeInteger(ramp) && ramp >= 0 && ramp <= 1000)
// Bound remote clock offset with the start and end of each metrics request.
// Use the upper bound for the latency check, so asymmetric links cannot make
// a slow delivery pass. A monotonic clock avoids wall-clock corrections mid-run.
const now = () => performance.timeOrigin + performance.now()
async function clockBounds() {
  let min = -Infinity,
    max = Infinity
  for (let i = 0; i < 5; i++) {
    const start = now()
    const response = await fetch(base + '/api/metrics', { signal: AbortSignal.timeout(15000) })
    const { serverTime } = await response.json()
    assert.ok(Number.isFinite(serverTime), 'Server clock unavailable')
    min = Math.max(min, serverTime - now() - 1)
    max = Math.min(max, serverTime - start + 1)
  }
  assert.ok(min <= max, 'Remote clocks disagree. Check time synchronization.')
  return { min: Math.floor(min), max: Math.ceil(max) }
}
const clock = await clockBounds()
const url =
  base.replace(/^http/, 'ws') +
  '/ws?matchId=' +
  matchId +
  '&' +
  (compact ? 'compact=1&' : '') +
  'since='
const state = await (await fetch(base + '/api/matches/' + matchId)).json()
assert.ok(Number.isSafeInteger(state.seq), 'No valid starting sequence')
const sockets = [],
  last = Array(clients).fill(state.seq),
  latencies = [],
  creationTimes = new Map(),
  caughtUp = new Set()
let ready = 0,
  notified = 0,
  maxDispatchMs = 0,
  maxWireBoundMs = 0,
  first
const timers = []
const timeout = setTimeout(
  () => {
    throw Error('Timed out. Check simulator and network.')
  },
  60000 + clients * ramp + sample * 3500,
)
await new Promise((resolve, reject) => {
  function connect(i) {
    const socket = new WebSocket(url + state.seq)
    sockets.push(socket)
    socket.on('error', reject)
    socket.on('close', (code) =>
      reject(Error('Client ' + i + ' disconnected early (' + code + ')')),
    )
    socket.on('message', (raw) => {
      try {
        const m = JSON.parse(raw)
        if (m.type === 'scoreboard' && m.caughtUp !== undefined) {
          assert(!caughtUp.has(i), 'Duplicate replay acknowledgement')
          caughtUp.add(i)
          if (++ready === clients) first = Math.max(...last) + 1
        }
        if (m.type !== 'ball') return
        assert.equal(m.seq, last[i] + 1, 'Missing or duplicate ball on client ' + i)
        last[i] = m.seq
        if (first && m.seq >= first && m.seq < first + sample) {
          const received = now() + clock.max
          if (m.viaNotify) notified++
          const elapsed = Math.ceil(received - m.ts)
          if (Number.isSafeInteger(m.dispatchedAt)) {
            maxDispatchMs = Math.max(maxDispatchMs, m.dispatchedAt - m.ts)
            maxWireBoundMs = Math.max(maxWireBoundMs, Math.ceil(received - m.dispatchedAt))
          }
          assert.ok(Number.isSafeInteger(elapsed) && elapsed >= 0, 'Invalid delivery timestamp')
          if (!creationTimes.has(m.seq)) creationTimes.set(m.seq, m.ts)
          assert.equal(m.ts, creationTimes.get(m.seq), 'Timestamp differs across clients')
          latencies.push(elapsed)
          if (latencies.length === sample * clients) resolve()
        }
      } catch (e) {
        reject(e)
      }
    })
  }
  // Any optional ramp applies only to connection setup. The measurement starts
  // after every client has finished replay. All must see the same live sample.
  for (let i = 0; i < clients; i++) {
    if (ramp) timers.push(setTimeout(() => connect(i), ramp * i))
    else connect(i)
  }
}).finally(() => {
  clearTimeout(timeout)
  for (const timer of timers) clearTimeout(timer)
  for (const ws of sockets) ws.terminate()
})
latencies.sort((a, b) => a - b)
const percentile = (p) => latencies[Math.ceil(p * latencies.length) - 1]
const late = latencies.filter((ms) => ms >= 1000).length
console.log(
  JSON.stringify({
    clients,
    compact,
    connectIntervalMs: ramp,
    first,
    last: first + sample - 1,
    deliveries: latencies.length,
    underOneSecond: latencies.length - late,
    notified,
    maxDispatchMs,
    maxWireBoundMs,
    clockOffsetBoundsMs: clock,
    p50UpperBoundMs: percentile(0.5),
    p95UpperBoundMs: percentile(0.95),
    maxUpperBoundMs: percentile(1),
  }),
)
assert.equal(creationTimes.size, sample)
assert.equal(late, 0, late + ' deliveries outside the strict one-second bound')
