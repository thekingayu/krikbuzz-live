import { once } from 'node:events'
import { it, expect, vi } from 'vitest'
import WebSocket from 'ws'
import { createApp } from '../server/app.js'
import { settings } from '../server/config.js'
import { delivery, scoreboard } from '../server/score.js'
import { startStream } from '../client/stream.js'

function client() {
  const socket = { close: vi.fn() }
  const fetchScore = vi.fn(() => new Promise(() => {}))
  let displayed
  const stream = startStream({
    initial: { game: 1, innings: 1, seq: 0, startSeq: 1, speed: 2500, summaries: [] },
    open: () => socket,
    online: () => true,
    token: () => null,
    fetchScore,
    emit: (m) => {
      if (m.match) displayed = m.match
    },
    status: () => {},
  })
  const send = (m) => socket.onmessage({ data: JSON.stringify(m) })
  send({ type: 'scoreboard', caughtUp: 0, match: { game: 1, seq: 0, startSeq: 1, speed: 2500 } })
  return { send, fetchScore, match: () => displayed, stop: stream.stop }
}

it('updates the full card from each ball through both innings and the next game', () => {
  const c = client()
  try {
    let rows = []
    for (let i = 1; i <= 241; i++) {
      if (i === 241) rows = []
      const innings = i <= 120 || i === 241 ? 1 : 2
      const game = i === 241 ? 2 : 1
      const b = delivery({ seq: i - 1, game, id: 'demo' }, scoreboard(rows, innings), () => 0.5)
      rows.push(b)
      const legal = ((i - 1) % 120) + 1
      c.send({ type: 'ball', ...b, score: [legal, 0, legal] })
      expect(c.match()).toMatchObject({
        game,
        innings,
        seq: i,
        scoreboard: { runs: legal, legalBalls: legal },
      })
      if (innings === 2) expect(c.match().scoreboard.target).toBe(121)
    }
    expect(c.match().startSeq).toBe(241)
    expect(c.fetchScore).not.toHaveBeenCalled()
  } finally {
    c.stop()
  }
})

it('requests an authoritative score if a calculated total disagrees', async () => {
  const c = client()
  try {
    const b = delivery({ seq: 0, game: 1, id: 'demo' }, scoreboard([]), () => 0.5)
    c.send({ type: 'ball', ...b, score: [99, 0, 1] })
    await Promise.resolve()
    expect(c.match().seq).toBe(0)
    expect(c.fetchScore).toHaveBeenCalledWith(0, expect.anything())
  } finally {
    c.stop()
  }
})

it('preserves the full stream and sends compact clients a complete checkpoint at over end', async () => {
  const app = await createApp({ ...settings({}), dbPath: ':memory:' }, false)
  const sockets = []
  try {
    app.server.listen(0, '127.0.0.1')
    await once(app.server, 'listening')
    const url = 'ws://127.0.0.1:' + app.server.address().port + '/ws?matchId=demo&since=0'
    const lists = [[], []]
    const connect = async (i) => {
      const ws = new WebSocket(url + (i ? '&compact=1' : ''))
      sockets.push(ws)
      await new Promise((resolve, reject) => {
        ws.on('error', reject)
        ws.on('message', (raw) => {
          const m = JSON.parse(raw)
          if (m.caughtUp === 0) resolve()
          if (m.caughtUp == null) lists[i].push(m)
        })
      })
    }
    await Promise.all([connect(0), connect(1)])
    for (let i = 0; i < 6; i++) app.sim.step(() => 0.5)
    await vi.waitFor(() => {
      for (const events of lists) expect(events.at(-1)?.match?.seq).toBe(6)
    })
    const of = (i, type) => lists[i].filter((m) => m.type === type)
    expect(of(0, 'ball')).toEqual(of(1, 'ball'))
    expect(of(0, 'scoreboard')).toHaveLength(6)
    expect(of(1, 'scoreboard')).toHaveLength(1)
    expect(of(1, 'scoreboard')[0].match.scoreboard.overs).toBe('1.0')
  } finally {
    for (const ws of sockets) ws.terminate()
    await app.close()
  }
})
