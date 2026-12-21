import WebSocket from 'ws'
import assert from 'node:assert/strict'
const base = process.env.BASE_URL || 'http://127.0.0.1:' + (process.env.PORT || 3000)
const state = async () => await (await fetch(base + '/api/matches/demo')).json()
function receive(since, count) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(base.replace(/^http/, 'ws') + '/ws?matchId=demo&since=' + since)
    const events = []
    const t = setTimeout(() => ws.terminate(), 45000)
    ws.on('error', reject)
    ws.on('close', () => {
      clearTimeout(t)
      if (events.length !== count) reject(Error('Missing balls'))
    })
    ws.on('message', (raw) => {
      const e = JSON.parse(raw)
      if (e.type !== 'ball') return
      events.push(e.seq)
      if (events.length === count) {
        ws.close()
        resolve(events)
      }
    })
  })
}
const start = (await state()).seq
const [first] = await receive(start, 1)
const deadline = Date.now() + 45000
while ((await state()).seq < first + 3) {
  if (Date.now() > deadline) throw Error('Simulator did not advance')
  await new Promise((resolve) => setTimeout(resolve, 300))
}
const received = await receive(first, 5)
assert.deepEqual(
  received,
  [1, 2, 3, 4, 5].map((i) => first + i),
)
console.log('Ordered replay and live tail verified', received)
