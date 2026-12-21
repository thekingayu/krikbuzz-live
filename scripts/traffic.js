// Whole-match soak with 50 real sockets. This uses only an isolated in-memory database.
import { createApp } from '../server/app.js'
import { settings } from '../server/config.js'
import { WebSocket } from 'ws'
import { once } from 'node:events'
import assert from 'node:assert/strict'
const count = Number(process.env.CLIENTS || 50)
const app = await createApp({ ...settings({ BALL_INTERVAL_MS: '100' }), dbPath: ':memory:' }, false)
const sockets = []
const stats = {
  connections: count,
  deliveries: 0,
  innings: 0,
  gameTransitions: 0,
  maximumLatencyMs: 0,
  maximumGapMs: 0,
}
try {
  app.server.listen(0, '127.0.0.1')
  await once(app.server, 'listening')
  const url = 'ws://127.0.0.1:' + app.server.address().port + '/ws?matchId=demo&since=0'
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(Error('No match rollover')), 50000)
    timer.unref()
    let ready = 0,
      finished = 0
    for (let i = 0; i < count; i++) {
      const ws = new WebSocket(url)
      sockets.push(ws)
      let last = 0,
        prev = null,
        summaryCount = 0
      ws.on('error', reject)
      ws.on('message', (raw) => {
        try {
          const m = JSON.parse(raw)
          if (m.type === 'scoreboard' && m.caughtUp !== undefined && ++ready === count)
            app.sim.schedule()
          if (m.type === 'innings_summary') {
            summaryCount++
            assert.equal(m.highlights.length, 3)
            if (i === 0) stats.innings++
          }
          if (m.type !== 'ball') return
          const delay = Date.now() - m.ts
          assert.equal(m.seq, last + 1)
          assert.ok(delay < 1000)
          last = m.seq
          stats.deliveries++
          stats.maximumLatencyMs = Math.max(stats.maximumLatencyMs, delay)
          if (prev) {
            const gap = m.ts - prev.ts
            assert.ok(gap <= 3000)
            stats.maximumGapMs = Math.max(stats.maximumGapMs, gap)
          }
          if (prev && prev.game !== m.game) {
            assert.equal(summaryCount, 2)
            if (i === 0) stats.gameTransitions++
            if (++finished === count) {
              clearTimeout(timer)
              resolve()
            }
          }
          prev = m
        } catch (e) {
          reject(e)
        }
      })
    }
  })
  console.log(JSON.stringify(stats))
} finally {
  for (const ws of sockets) ws.terminate()
  await app.close()
}
