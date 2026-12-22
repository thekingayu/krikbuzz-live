import { WebSocketServer, WebSocket } from 'ws'
import { log } from './config.js'

export function replayGate(since, send) {
  let last = since,
    buffer = []
  const direct = (raw, event) => {
    if (event.type === 'ball') {
      if (event.seq <= last) return
      if (event.seq !== last + 1) throw Error('Sequence gap')
      last = event.seq
    }
    send(raw)
  }
  return {
    live(raw, event) {
      if (buffer) buffer.push([raw, event])
      else direct(raw, event)
    },
    replay(ball) {
      const event = { type: 'ball', ...ball }
      direct(JSON.stringify(event), event)
    },
    flush() {
      for (const [raw, event] of buffer) direct(raw, event)
      buffer = null
      return last
    },
  }
}

export function createHub(server, repo, authenticate, origins) {
  const wss = new WebSocketServer({ noServer: true, maxPayload: 4096, perMessageDeflate: false })
  const channels = new Map()
  const counters = { balls: 0, deliveries: 0, lastLatencyMs: 0, maxLatencyMs: 0, dropped: 0 }
  const timings = []
  const metrics = () => ({
    ...counters,
    clients: wss.clients.size,
    p95LatencyMs: timings.length
      ? [...timings].sort((a, b) => a - b)[Math.ceil(timings.length * 0.95) - 1]
      : 0,
  })
  server.on('upgrade', (req, socket, head) => {
    let u
    try {
      u = new URL(req.url, 'http://localhost')
    } catch {
      return socket.destroy()
    }
    const id = u.searchParams.get('matchId'),
      since = Number(u.searchParams.get('since') || 0)
    const origin = req.headers.origin
    if (
      origin &&
      !origins?.includes('*') &&
      !origins?.includes(origin) &&
      !['http://' + req.headers.host, 'https://' + req.headers.host].includes(origin)
    )
      return socket.destroy()
    if (u.pathname !== '/ws' || id !== 'demo' || !Number.isSafeInteger(since) || since < 0)
      return socket.destroy()
    wss.handleUpgrade(req, socket, head, (ws) => connect(ws, id, since).catch(() => ws.terminate()))
  })
  async function connect(ws, id, since) {
    ws.alive = true
    const group = channels.get(id) || new Set()
    channels.set(id, group)
    const send = (raw) => {
      if (ws.readyState !== WebSocket.OPEN) return
      if (ws.bufferedAmount > 2 ** 20) {
        counters.dropped++
        ws.terminate()
        return
      }
      ws.send(raw)
    }
    const gate = replayGate(since, send)
    ws.gate = gate
    group.add(ws)
    ws.on('pong', () => {
      ws.alive = true
    })
    ws.on('error', () => ws.terminate())
    ws.on('close', () => group.delete(ws))
    ws.on('message', async (data) => {
      try {
        const body = JSON.parse(data.toString())
        if (body.type === 'auth') {
          ws.uid = null
          const version = (ws.authVersion = (ws.authVersion || 0) + 1)
          const u = await authenticate(body.token)
          if (version === ws.authVersion) ws.uid = u?.id
        }
      } catch {
        ws.uid = null
      }
    })
    const initial = await repo.snapshot(id)
    const head = initial.seq
    if (since > head) {
      ws.close(4001, 'Reset cursor')
      return
    }
    send(JSON.stringify({ type: 'hello', matchId: id, seq: head, since }))
    let cursor = since
    async function drain() {
      if (ws.readyState !== WebSocket.OPEN) return
      try {
        if (ws.bufferedAmount > 262144) return setTimeout(drain, 20)
        if (cursor < head) {
          const rows = await repo.history(id, cursor, Math.min(256, head - cursor))
          if (!rows.length) throw Error('Missing sequence')
          for (const b of rows) {
            gate.replay(b)
            cursor = b.seq
          }
          return setImmediate(drain)
        }
        const snapshot = cursor === since ? initial : await repo.snapshot(id)
        const seq = gate.flush()
        send(JSON.stringify({ type: 'scoreboard', caughtUp: seq - since, match: snapshot }))
      } catch {
        ws.terminate()
      }
    }
    drain()
  }
  function receive(id, raw, event) {
    const group = channels.get(id)
    for (const ws of group || []) {
      if (event.type === 'prediction_result' && ws.uid !== event.user_id) continue
      try {
        ws.gate.live(raw, event)
      } catch {
        ws.terminate()
      }
    }
    if (event.type === 'ball') {
      const latency = Date.now() - event.ts
      counters.lastLatencyMs = latency
      counters.maxLatencyMs = Math.max(latency, counters.maxLatencyMs)
      counters.balls++
      counters.deliveries += group?.size || 0
      timings.push(latency)
      if (timings.length > 500) timings.shift()
      if (latency >= 1000) log('ball.slow', { seq: event.seq, latency })
    }
  }
  const heartbeat = setInterval(() => {
    const ping = JSON.stringify({ type: 'ping', ts: Date.now() })
    for (const ws of wss.clients) {
      if (!ws.alive) {
        ws.terminate()
        continue
      }
      ws.alive = false
      ws.ping()
      ws.send(ping)
    }
  }, 20000)
  return {
    receive,
    metrics,
    hasViewers: () => wss.clients.size > 0,
    close() {
      clearInterval(heartbeat)
      for (const ws of wss.clients) ws.terminate()
      wss.close()
    },
  }
}
