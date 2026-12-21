import { once } from 'node:events'
import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'
import request from 'supertest'
import WebSocket from 'ws'
import { createPreview } from '../server/vercel.js'

it('pins an installable Node major and ships the Vite pages and SQLite schema', () => {
  const read = (file) => JSON.parse(readFileSync(file, 'utf8'))
  const pkg = read('package.json')
  const lock = read('package-lock.json')
  const vercel = read('vercel.json')
  expect(pkg.engines.node).toBe('24.x')
  expect(lock.packages[''].engines).toEqual(pkg.engines)
  expect(lock.packages['node_modules/better-sqlite3'].engines.node.split(' || ')).toContain('24.x')
  expect(vercel.outputDirectory).toBe('dist')
  expect(vercel.cleanUrls).toBe(true)
  expect(vercel.functions['api/runtime.js'].includeFiles).toBe('server/schema.sql')
  expect(vercel.rewrites.map((r) => r.source)).toEqual(['/ws', '/api/:route*'])
})

it('serves original and rewritten API paths and keeps the local admin password disabled', async () => {
  const runtime = await createPreview({ ADMIN_PASSWORD: 'Admin@12345' })
  try {
    const http = request(runtime.server)
    await http.get('/api/health').expect(200, { status: 'ok' })
    await http.get('/api/runtime?__route=health').expect(200, { status: 'ok' })
    await http.get('/api/runtime?__route=matches%2Fdemo%2Fballs&since=-1').expect(400)
    await http.get('/api/runtime?__route=matches/demo/balls&since=0').expect(200)
    await http
      .post('/api/auth/login')
      .send({ email: 'admin@krikbuzz.live', password: 'Admin@12345' })
      .expect(401)
  } finally {
    await runtime.close()
  }
})

it.each(['/ws', '/api/runtime'])('replays and streams on %s from the same HTTP server', async (path) => {
  const runtime = await createPreview({ BALL_INTERVAL_MS: '250' })
  let ws
  try {
    runtime.server.listen(0, '127.0.0.1')
    await once(runtime.server, 'listening')
    runtime.sim.step()
    const base = '127.0.0.1:' + runtime.server.address().port
    const snapshot = await (await fetch('http://' + base + '/api/matches/demo')).json()
    const seen = []
    ws = new WebSocket('ws://' + base + path + '?matchId=demo&since=' + (snapshot.seq - 1))
    await new Promise((resolve, reject) => {
      ws.on('error', reject)
      ws.on('message', (raw) => {
        const e = JSON.parse(raw)
        if (e.type === 'ball') seen.push(e.seq)
        if (seen.length === 2) resolve()
      })
    })
    expect(seen).toEqual([snapshot.seq, snapshot.seq + 1])
  } finally {
    ws?.terminate()
    await runtime.close()
  }
})
