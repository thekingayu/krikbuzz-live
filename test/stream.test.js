import { it, expect, vi, afterEach } from 'vitest'
import { startStream } from '../client/stream.js'
import { historyScore, historyResult } from '../shared/archive.js'

const score = (seq) => ({ seq, speed: 2500, status: 'live', game: 1, startSeq: 1 })
function fixture(fetchScore) {
  vi.useFakeTimers()
  const sockets = [],
    events = [],
    states = []
  const open = (since) => {
    const ws = {
      since,
      close: vi.fn(),
      message: (m) => ws.onmessage?.({ data: JSON.stringify(m) }),
    }
    sockets.push(ws)
    return ws
  }
  const stream = startStream({
    initial: score(2),
    open,
    fetchScore,
    online: () => true,
    token: () => null,
    emit: (e) => events.push(e),
    status: (s) => states.push(s),
  })
  sockets[0].message({ type: 'scoreboard', match: score(2), caughtUp: 0 })
  return { sockets, events, states, stream }
}
afterEach(() => vi.useRealTimers())
it('loads the active game before opening a socket for a day-old cache', async () => {
  vi.useFakeTimers()
  const latest = { ...score(21538), game: 89, startSeq: 21537 }
  const open = vi.fn(() => ({ close: vi.fn() }))
  const fetchScore = vi.fn(async () => ({ ...latest, balls: [{ seq: 21537 }, { seq: 21538 }] }))
  const emit = vi.fn()
  const stream = startStream({
    initial: score(2),
    lastBallAt: Date.now() - 86400000,
    open,
    fetchScore,
    online: () => true,
    token: () => null,
    emit,
    status: vi.fn(),
  })
  await vi.advanceTimersByTimeAsync(1)
  expect(fetchScore).toHaveBeenCalledWith(0, expect.anything())
  expect(open).toHaveBeenCalledExactlyOnceWith(21538)
  expect(emit).toHaveBeenCalledWith(expect.objectContaining({ match: latest, after: 21536 }))
  stream.stop()
})
it('recovers all 18 missed deliveries on a socket error without waiting for close', async () => {
  const balls = Array.from({ length: 18 }, (_, i) => ({ seq: i + 3 }))
  const { sockets, events, stream } = fixture(async () => ({ ...score(20), balls }))
  sockets[0].onerror()
  await vi.advanceTimersByTimeAsync(700)
  expect(events.at(-1)).toMatchObject({ type: 'snapshot', after: 2, balls })
  expect(sockets[1].since).toBe(20)
  sockets[1].message({ type: 'scoreboard', match: score(20), caughtUp: 0 })
  sockets[1].message({ type: 'ball', seq: 21 })
  sockets[1].message({ type: 'scoreboard', match: score(21) })
  expect(events.at(-1).match.seq).toBe(21)
  stream.stop()
})
it('recovers before two more deliveries even when the old socket still receives heartbeats', async () => {
  const fetchScore = vi.fn(async () => ({ ...score(3), balls: [{ seq: 3 }] }))
  const { sockets, events, states, stream } = fixture(fetchScore)
  await vi.advanceTimersByTimeAsync(3000)
  sockets[0].message({ type: 'ping' })
  sockets[0].message({ type: 'scoreboard', match: score(2) })
  await vi.advanceTimersByTimeAsync(900)
  expect(fetchScore).toHaveBeenCalledWith(2, expect.anything())
  expect(sockets[0].close).toHaveBeenCalled()
  expect(events.at(-1).balls).toEqual([{ seq: 3 }])
  expect(states.at(-1)).toBe('polling')
  await vi.advanceTimersByTimeAsync(650)
  expect(sockets[1].since).toBe(3)
  sockets[1].message({ type: 'scoreboard', match: score(3), caughtUp: 0 })
  sockets[1].message({ type: 'ball', seq: 4 })
  sockets[1].message({ type: 'scoreboard', match: score(4) })
  expect(states.at(-1)).toBe('live')
  await vi.advanceTimersByTimeAsync(3100)
  expect(fetchScore).toHaveBeenCalledTimes(1)
  stream.stop()
  expect(vi.getTimerCount()).toBe(0)
})
it('a late HTTP response cannot overwrite a newer socket replay', async () => {
  let resolve
  const { sockets, events, stream } = fixture(
    () =>
      new Promise((done) => {
        resolve = done
      }),
  )
  sockets[0].message({ type: 'ball', seq: 6 })
  await vi.advanceTimersByTimeAsync(700)
  for (const seq of [3, 4, 5, 6]) sockets[1].message({ type: 'ball', seq })
  sockets[1].message({ type: 'scoreboard', match: score(6), caughtUp: 4 })
  resolve({ ...score(3), balls: [{ seq: 3 }] })
  await vi.advanceTimersByTimeAsync(1)
  expect(events.filter((m) => m.type === 'snapshot')).toHaveLength(0)
  expect(events.filter((m) => m.type === 'ball').map((m) => m.seq)).toEqual([3, 4, 5, 6])
  expect(events.at(-1)).toMatchObject({ type: 'connected', missed: 4 })
  stream.stop()
})
it('refreshes a resumed tab immediately, and keeps polling when the WS endpoint is unavailable', async () => {
  const fetchScore = vi.fn(async (after) => ({ ...score(after + 1), balls: [{ seq: after + 1 }] }))
  const { sockets, stream, events } = fixture(fetchScore)
  vi.setSystemTime(Date.now() + 45000)
  stream.resume()
  await vi.advanceTimersByTimeAsync(2600)
  expect(sockets[0].close).toHaveBeenCalled()
  expect(events.filter((m) => m.type === 'snapshot').map((m) => m.match.seq)).toEqual([3, 4, 5])
  stream.stop()
})
it('formats old Postgres rows and new scorecards without inventing a margin', () => {
  const game = { mumbai: 146, delhi: 147, completed: 1, mumbaiWickets: 4, delhiWickets: 6 }
  expect(historyScore(game, 0)).toBe('146/4')
  expect(historyScore(game, 1)).toBe('147/6')
  expect(historyResult(game)).toBe('Delhi won by 4 wickets')
  expect(historyScore({ ...game, completed: 0, innings: 1 }, 1)).toBe('—')
  expect(historyScore({ ...game, delWickets: 0 }, 1)).toBe('147/0')
  expect(historyResult({ ...game, delhiWickets: undefined })).toBe('Delhi won')
  expect(historyResult({ ...game, delWickets: 9 })).toBe('Delhi won by 1 wicket')
  expect(historyResult({ ...game, delhi: 145 })).toBe('Mumbai won by 1 run')
})
