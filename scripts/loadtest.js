import WebSocket from 'ws'
import assert from 'node:assert/strict'
const port = process.env.PORT || 3000
const base = process.env.BASE_URL || 'http://127.0.0.1:' + port
const clients = Number(process.env.CLIENTS || 50)
const sample = Number(process.env.BALLS || 8)
const ramp = Number(process.env.CONNECT_INTERVAL_MS || 0)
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
const url = base.replace(/^http/, 'ws') + '/ws?matchId=demo&since='
const state = await (await fetch(base + '/api/matches/demo')).json()
const sockets = [],
  last = Array(clients).fill(state.seq),
  latencies = []
let ready = 0,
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
        if (m.type === 'scoreboard' && m.caughtUp !== undefined && ++ready === clients)
          first = Math.max(...last) + 1
        if (m.type !== 'ball') return
        assert.equal(m.seq, last[i] + 1, 'Missing or duplicate ball on client ' + i)
        last[i] = m.seq
        if (first && m.seq >= first && m.seq < first + sample) {
          const elapsed = Math.ceil(now() + clock.max - m.ts)
          assert.ok(
            elapsed >= 0 && elapsed < 1000,
            'Latency ' + elapsed + 'ms for ' + m.seq + ' on client ' + i,
          )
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
console.log({
  clients,
  connectIntervalMs: ramp,
  first,
  last: first + sample - 1,
  deliveries: latencies.length,
  clockOffsetBoundsMs: clock,
  maxUpperBoundMs: Math.max(...latencies),
})
