import { WebSocketServer, WebSocket } from 'ws'
import { channels as roomIds } from '../shared/fixtures.js'
import { log } from './config.js'

export function replayGate(since, send) {
  let last = since,
    buffer = [],
    through = 0
  const direct = (raw, event, batch) => {
    if (batch && batch <= through) return false
    if (event.type === 'ball') {
      if (event.seq <= last) return false
      if (event.seq !== last + 1) throw Error('Sequence gap')
      last = event.seq
    }
    return send(raw, event.type) !== false
  }
  return {
    live(raw, event, batch) {
      if (!buffer) return direct(raw, event, batch)
      buffer.push([raw, event, batch])
      return false
    },
    replay(ball) {
      const event = { type: 'ball', ...ball }
      direct(JSON.stringify(event), event)
    },
    flush(snapshotBatch = 0) {
      through = snapshotBatch
      for (const [raw, event, batch] of buffer) direct(raw, event, batch)
      buffer = null
      return last
    },
  }
}

export function createHub(server, resolveRoom, authenticate, origins) {
  // Compress only public scoreboards. Small events go straight onto the wire
  // and no compression dictionary is shared between messages.
  const wss = new WebSocketServer({
    noServer: true,
    maxPayload: 4096,
    perMessageDeflate: {
      serverNoContextTakeover: true,
      clientNoContextTakeover: true,
      threshold: 1024,
      concurrencyLimit: 8,
      zlibDeflateOptions: { level: 2, memLevel: 5 },
    },
  })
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
    if (u.pathname !== '/ws' || !roomIds.includes(id) || !Number.isSafeInteger(since) || since < 0)
      return socket.destroy()
    const compact = u.searchParams.get('compact') === '1'
    wss.handleUpgrade(req, socket, head, (ws) =>
      connect(ws, id, since, compact).catch(() => ws.terminate()),
    )
  })
  let slot = 0
  async function connect(ws, id, since, compact) {
    ws.lastPong = Date.now()
    ws.compact = compact
    const group = channels.get(id) || new Set()
    channels.set(id, group)
    const phase = (slot++ % 10) * 5
    let pending, flushTimer
    const write = (raw, type) => {
      if (ws.readyState !== WebSocket.OPEN) return false
      if (ws.bufferedAmount > 2 ** 20) {
        counters.dropped++
        ws.terminate()
        return false
      }
      ws.send(raw, { binary: false, compress: type === 'scoreboard' })
      return true
    }
    function flush() {
      clearTimeout(flushTimer)
      const batch = pending
      pending = null
      for (const [raw, type] of batch) write(raw, type)
    }
    const send = (raw, type) => {
      // Prioritize the small delivery on every connection. Spread secondary
      // frames across a short window instead of sending 50 large cards at once.
      if (pending && type === 'ball') flush()
      if (pending) {
        pending.push([raw, type])
        return true
      }
      const sent = write(raw, type)
      if (sent && type === 'ball' && ws.ready && group.size >= 4) {
        pending = []
        flushTimer = setTimeout(flush, 20 + phase)
      }
      return sent
    }
    const gate = replayGate(since, send)
    ws.gate = gate
    group.add(ws)
    let repo
    ws.on('pong', () => {
      ws.lastPong = Date.now()
    })
    ws.on('error', () => ws.terminate())
    ws.on('close', () => {
      clearTimeout(flushTimer)
      group.delete(ws)
      repo?.viewerChange?.()
    })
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
    repo = (await resolveRoom(id)).repo
    if (ws.readyState !== WebSocket.OPEN) return
    repo.viewerChange?.()
    const { snapshot: initial, through } = repo.connectionHead
      ? await repo.connectionHead(id)
      : { snapshot: await repo.snapshot(id) }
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
        const seq = gate.flush(through)
        ws.ready = true
        send(
          JSON.stringify({ type: 'scoreboard', caughtUp: seq - since, match: snapshot }),
          'scoreboard',
        )
      } catch {
        ws.terminate()
      }
    }
    drain()
  }
  function receive(id, raw, event, batch) {
    const group = channels.get(id)
    let sent = 0
    const wire = Buffer.from(
      event.type === 'ball' ? JSON.stringify({ ...event, dispatchedAt: Date.now() }) : raw,
    )
    const skipCompact =
      (event.type === 'commentary' && !event.generated) ||
      (event.type === 'scoreboard' &&
        event.delivery &&
        !event.match.scoreboard.finished &&
        event.match.scoreboard.legalBalls % 6 !== 0)
    for (const ws of group || []) {
      if (ws.compact && ws.ready && skipCompact) continue
      if (event.type === 'prediction_result' && ws.uid !== event.user_id) continue
      try {
        if (ws.gate.live(wire, event, batch)) sent++
      } catch {
        ws.terminate()
      }
    }
    if (event.type === 'ball' && sent) {
      const latency = Date.now() - event.ts
      counters.lastLatencyMs = latency
      counters.maxLatencyMs = Math.max(latency, counters.maxLatencyMs)
      counters.balls++
      counters.deliveries += sent
      timings.push(latency)
      if (timings.length > 500) timings.shift()
      if (latency >= 1000) log('ball.slow', { seq: event.seq, latency })
    }
  }
  // A protocol ping checks the return path between deliveries, even when a
  // viewer only watches. Keep the application-level heartbeat at 20 seconds.
  let beat = 0
  const heartbeat = setInterval(() => {
    const now = Date.now()
    const ping = ++beat % 10 === 0 ? JSON.stringify({ type: 'ping', ts: now }) : null
    for (const ws of wss.clients) {
      if (ws.readyState !== WebSocket.OPEN) continue
      if (now - ws.lastPong > 30000) {
        ws.terminate()
        continue
      }
      ws.ping()
      if (ping) ws.send(ping)
    }
  }, 2000)
  return {
    receive,
    metrics,
    hasViewers: (id) => (id ? !!channels.get(id)?.size : wss.clients.size > 0),
    close() {
      clearInterval(heartbeat)
      for (const ws of wss.clients) ws.terminate()
      wss.close()
    },
  }
}
