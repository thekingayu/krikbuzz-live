import 'dotenv/config'
import { fork } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { once } from 'node:events'
import { createServer } from 'node:net'
import { randomUUID } from 'node:crypto'
import assert from 'node:assert/strict'
import { setTimeout as sleep } from 'node:timers/promises'
import { WebSocket } from 'ws'

if (!process.env.REDIS_URL) throw Error('Set REDIS_URL to a test Redis endpoint')
const dir = mkdtempSync(join(tmpdir(), 'krikbuzz-two-'))
const env = {
  ...process.env,
  REDIS_PREFIX: 'test:' + randomUUID() + ':',
  DB_PATH: join(dir, 'shared.db'),
  ADMIN_PASSWORD: randomUUID(),
  BALL_INTERVAL_MS: '350',
  GEMINI_API_KEY: '',
}
const children = [],
  clients = [],
  errors = []
async function until(check, description, ms = 15000) {
  const end = Date.now() + ms
  while (Date.now() < end) {
    if (errors.length) throw errors[0]
    if (await check()) return
    await sleep(45)
  }
  throw Error('Timed out during ' + description)
}
async function spawn() {
  const tmp = createServer()
  tmp.listen(0, '127.0.0.1')
  await once(tmp, 'listening')
  const port = tmp.address().port
  await new Promise((resolve) => tmp.close(resolve))
  const p = fork(new URL('../server/index.js', import.meta.url), [], {
    env: { ...env, PORT: String(port) },
    silent: true,
  })
  children.push(p)
  p.stderr.on('data', (s) => process.stderr.write(s))
  p.stdout.resume()
  const base = 'http://127.0.0.1:' + port
  async function call(url, body, token) {
    const r = await fetch(base + '/api/' + url, {
      method: body ? 'POST' : 'GET',
      body: body ? JSON.stringify(body) : undefined,
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
    })
    assert.ok(r.ok, 'HTTP ' + r.status + ' ' + url)
    return r.json()
  }
  await until(
    () =>
      call('health').then(
        () => true,
        () => false,
      ),
    'server boot',
  )
  return { p, call, base }
}
async function stop(p) {
  if (p.exitCode !== null || p.signalCode) return
  const exit = once(p, 'exit')
  p.kill('SIGKILL')
  await exit
}
try {
  const nodes = [await spawn(), await spawn()]
  const metrics = async () => Promise.all(nodes.map((n) => n.call('metrics')))
  await until(async () => (await metrics()).filter((m) => m.leader).length === 1, 'leader election')
  const leader = (await metrics()).findIndex((m) => m.leader),
    follower = 1 - leader
  const path = 'matches/demo',
    since = (await nodes[leader].call(path)).seq
  for (let i = 0; i < 50; i++) {
    const node = i % 2
    const ws = new WebSocket(
      nodes[node].base.replace('http:', 'ws:') + '/ws?matchId=demo&since=' + since,
    )
    const client = { node, ws, seq: since, delays: new Map() }
    clients.push(client)
    ws.on('error', (e) => {
      if (!client.retired) errors.push(e)
    })
    ws.on('message', (raw) => {
      const event = JSON.parse(raw)
      if (event.type === 'scoreboard' && event.caughtUp !== undefined) client.synced = true
      if (event.type === 'chat') client.chat = event.text
      if (event.type === 'ball') {
        if (event.seq !== client.seq + 1) errors.push(Error('Sequence gap on connection ' + i))
        client.seq = event.seq
        client.delays.set(event.seq, Date.now() - event.ts)
      }
    })
  }
  await until(() => clients.every((c) => c.synced), 'socket catch-up')
  const start = Math.max(...clients.map((c) => c.seq)) + 1
  const fan = await nodes[0].call('auth/signup', {
    name: 'Test fan',
    email: 'fan@example.test',
    password: randomUUID(),
  })
  await nodes[1].call(path + '/chat', { text: 'what a hit' }, fan.token)
  await until(() => clients.every((c) => c.chat === 'what a hit' && c.seq >= start + 9), 'fan-out')
  const delays = clients.flatMap((c) => Array.from({ length: 10 }, (_, i) => c.delays.get(start + i)))
  const maxMs = Math.max(...delays)
  assert.ok(maxMs < 1000, 'Maximum delay ' + maxMs)
  assert.equal((await metrics()).filter((m) => m.leader).length, 1)
  const last = Math.max(...clients.map((c) => c.seq))
  const active = clients.filter((c) => c.node === follower)
  clients.filter((c) => c.node === leader).forEach((c) => (c.retired = true))
  const killed = Date.now()
  await stop(nodes[leader].p)
  await until(
    async () => (await nodes[follower].call('metrics')).leader && active.every((c) => c.seq > last),
    'leader failover',
    18000,
  )
  assert.equal(errors.length, 0)
  assert.ok(Date.now() - killed < 3000, 'Leader replacement took more than 3 seconds')
  console.log(
    JSON.stringify({
      instances: 2,
      clients: 50,
      deliveries: delays.length,
      maxMs,
      chat: 'all clients',
      takeoverMs: Date.now() - killed,
      remainingClients: active.length,
      sequenceAfterTakeover: active[0].seq,
    }),
  )
} finally {
  for (const c of clients) c.ws.terminate()
  await Promise.all(children.map((p) => stop(p)))
  rmSync(dir, { recursive: true, force: true, maxRetries: 4 })
}
