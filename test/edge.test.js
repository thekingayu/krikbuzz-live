import { it, expect, vi } from 'vitest'
import Database from 'better-sqlite3'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import request from 'supertest'
import { settings } from '../server/config.js'
import { createApp } from '../server/app.js'
import { repository } from '../server/repository.js'
import { createAI } from '../server/ai.js'

it('caps an exclusive replay at 5000 with a continuation flag', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'krikbuzz-window-'))
  const c = { ...settings({}), dbPath: join(dir, 'match.db') }
  const svc = await createApp(c, false)
  try {
    const db = new Database(c.dbPath)
    db.exec(`WITH RECURSIVE s(x) AS (SELECT 1 UNION ALL SELECT x+1 FROM s WHERE x<5001)
    INSERT INTO balls(seq,match_id,game,innings,"over",ball_in_over,legal)
    SELECT x,'demo',1,1,0,1,1 FROM s`)
    db.close()
    const http = request(svc.app)
    const { body } = await http.get('/api/matches/demo/balls').expect(200)
    expect(body.hasMore).toBe(true)
    expect(body.balls).toHaveLength(5000)
    const last = await http.get('/api/matches/demo/balls?since=5000').expect(200)
    expect(last.body.hasMore).toBe(false)
    expect(last.body.balls[0].seq).toBe(5001)
  } finally {
    await svc.close()
    rmSync(dir, { recursive: true, force: true })
  }
})
it('resolves a partial over exactly once on the tenth wicket', () => {
  const repo = repository({ ...settings({}), dbPath: ':memory:' })
  try {
    for (let i = 0; i < 5; i++) repo.tick(() => 0.1)
    repo.predict('demo', 1, { innings: 1, over: 1, bucket: '0-5' })
    for (let i = 0; i < 4; i++) repo.tick(() => 0.1)
    const m = repo.snapshot()
    expect(m.scoreboard.wickets).toBe(9)
    const end = repo.tick(() => 0.1)
    expect(end.results).toHaveLength(1)
    expect(end.results[0]).toMatchObject({ points: 10, scored: 1, runs: 0 })
    expect(end.summary).toHaveLength(3)
    expect(end.match.scoreboard.wickets).toBe(10)
    expect(repo.tick()).toBeUndefined()
  } finally {
    repo.close()
  }
})
it('uses recorded facts scoped to the right match and over', async () => {
  const config = { ...settings({}), dbPath: ':memory:' }
  const repo = repository(config)
  try {
    for (let i = 0; i < 6; i++) repo.tick(() => 0.97)
    repo.tick(() => 0.9)
    const ask = (q) => createAI(config).ask(repo, 'demo', q)
    expect(await ask('How many sixes in over 1?')).toContain('6 sixes')
    expect(await ask('Boundaries in over 2')).toContain('1 four')
    expect(await ask('What was the powerplay score?')).toContain('40/0')
    expect(await ask('How many sixes in over 3?')).toContain('only answer')
    repo.simulate('demo', 'reset')
    expect(await ask('How many sixes?')).toContain('0 sixes')
  } finally {
    repo.close()
  }
})
it('shares a true time window across two connections and frees slots after ten seconds', () => {
  const dir = mkdtempSync(join(tmpdir(), 'krikbuzz-rate-'))
  const config = { ...settings({}), dbPath: join(dir, 'match.db') }
  const a = repository(config),
    b = repository(config)
  try {
    vi.useFakeTimers()
    for (let i = 0; i < 5; i++) expect((i % 2 ? a : b).chatDelay(1)).toBe(0)
    expect(b.chatDelay(1)).toBe(10)
    vi.advanceTimersByTime(9999)
    expect(a.chatDelay(1)).toBe(1)
    vi.advanceTimersByTime(1)
    expect(a.chatDelay(1)).toBe(0)
  } finally {
    vi.useRealTimers()
    a.close()
    b.close()
    rmSync(dir, { recursive: true, force: true })
  }
})
