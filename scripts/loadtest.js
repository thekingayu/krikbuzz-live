import WebSocket from 'ws'
import assert from 'node:assert/strict'
const port = process.env.PORT || 3000
const base = process.env.BASE_URL || 'http://127.0.0.1:' + port
const clients = Number(process.env.CLIENTS || 50)
const sample = Number(process.env.BALLS || 8)
const url = base.replace(/^http/, 'ws') + '/ws?matchId=demo&since='
const state = await (await fetch(base + '/api/matches/demo')).json()
const sockets = [],
  last = Array(clients).fill(state.seq),
  latencies = []
let ready = 0,
  first
const timeout = setTimeout(
  () => {
    throw Error('Timed out. Check simulator and network.')
  },
  60000 + sample * 3500,
)
await new Promise((resolve, reject) => {
  for (let i = 0; i < clients; i++) {
    const socket = new WebSocket(url + state.seq)
    sockets.push(socket)
    socket.on('error', reject)
    socket.on('close', () => reject(Error('Client disconnected early')))
    socket.on('message', (raw) => {
      try {
        const m = JSON.parse(raw)
        if (m.type === 'scoreboard' && m.caughtUp !== undefined && ++ready === clients)
          first = Math.max(...last) + 1
        if (m.type !== 'ball') return
        assert.equal(m.seq, last[i] + 1, 'Missing or duplicate ball on client ' + i)
        last[i] = m.seq
        if (first && m.seq >= first && m.seq < first + sample) {
          const elapsed = Date.now() - m.ts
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
}).finally(() => {
  clearTimeout(timeout)
  for (const ws of sockets) ws.terminate()
})
console.log({
  clients,
  first,
  last: first + sample - 1,
  deliveries: latencies.length,
  maxMs: Math.max(...latencies),
})
