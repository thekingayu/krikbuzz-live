import { describe, it, expect } from 'vitest'
import { scoreboard } from '../server/score.js'
import { bucket, points, nextOver, squads, overs } from '../shared/cricket.js'
import { localModerate } from '../server/ai.js'
import { replayGate } from '../server/hub.js'
function ball(n, extra_type = null, extras = 0) {
  return {
    innings: 1,
    batter: squads[0][0],
    bowler: squads[1][10],
    runs_bat: n,
    extras,
    extra_type,
    over: 0,
    legal: !['wide', 'noball'].includes(extra_type),
  }
}
describe('Cricket laws and calculations', () => {
  it('uses legal balls for overs and charges wides and no-balls, but not byes, to bowlers', () => {
    const s = scoreboard([
      ball(0, 'wide', 1),
      ball(4, 'noball', 1),
      ball(0, 'bye', 1),
      ball(0, 'legbye', 1),
      ball(2),
    ])
    expect(s).toMatchObject({
      runs: 10,
      wickets: 0,
      legalBalls: 3,
      runRate: 20,
      overs: '0.3',
      extras: 4,
    })
    expect(s.bowlers[0]).toMatchObject({ runs: 8, balls: 3, economy: 16 })
    expect(s.batters[0]).toMatchObject({ runs: 6, balls: 4 })
    expect(overs(75)).toBe('12.3')
  })
  it('projects runs per remaining over, never per remaining ball', () => {
    expect(scoreboard([])).toMatchObject({ projected: 160, probability: 50 })
    const s = scoreboard([4, 0, 2, 2, 0, 0].map((n) => ball(n)))
    expect(s.projected).toBe(160)
    expect(s.bowler).toBe(squads[1][10])
    expect(s.striker).toBe(squads[0][1])
    expect(nextOver(s)).toEqual({ innings: 1, over: 1 })
  })
  it('locks on an illegal delivery and handles a chase ending without a legal ball', () => {
    expect(nextOver(scoreboard([ball(0, 'wide', 1)])).over).toBe(1)
    const rows = [ball(0), { ...ball(0, 'wide', 1), innings: 2, batter: squads[1][0] }]
    expect(scoreboard(rows, 2)).toMatchObject({
      target: 1,
      runs: 1,
      finished: true,
      legalBalls: 0,
      probability: 0,
    })
  })
  it('sets required rate and rotates strike correctly', () => {
    const s = scoreboard([ball(6), { ...ball(1), batter: squads[1][0], innings: 2 }], 2)
    expect(s.striker).toBe(squads[1][1])
    expect(s.requiredRate).toBe(0.3)
    expect(s.need).toBe(6)
  })
  it('scores all bucket boundaries and distances', () => {
    expect([0, 5, 6, 10, 11, 30].map(bucket)).toEqual(['0-5', '0-5', '6-10', '6-10', '11+', '11+'])
    expect([4, 8, 16].map((n) => points('0-5', n))).toEqual([10, 3, 0])
    expect(points('11+', 10)).toBe(3)
  })
})
it('replays before live messages, suppresses duplicates and rejects sequence gaps', () => {
  const out = [],
    gate = replayGate(3, (s) => out.push(JSON.parse(s).seq))
  const live = (seq) => gate.live(JSON.stringify({ type: 'ball', seq }), { type: 'ball', seq })
  live(5)
  live(6)
  gate.replay({ seq: 4 })
  gate.replay({ seq: 5 })
  expect(gate.flush()).toBe(6)
  live(6)
  live(7)
  expect(out).toEqual([4, 5, 6, 7])
  expect(() => live(9)).toThrow('gap')
})
it('skips stale journal batches after an idle worker wakes without skipping replay', () => {
  const out = []
  const gate = replayGate(7, (raw) => out.push(raw))
  gate.live('old score', { type: 'scoreboard' }, 40)
  gate.live('old ball', { type: 'ball', seq: 8 }, 41)
  gate.live('new ball', { type: 'ball', seq: 9 }, 42)
  gate.replay({ seq: 8 })
  expect(gate.flush(41)).toBe(9)
  expect(gate.live('late old score', { type: 'scoreboard' }, 41)).toBe(false)
  expect(gate.live('live score', { type: 'scoreboard' }, 42)).toBe(true)
  expect(out).toEqual(['{"type":"ball","seq":8}', 'new ball', 'live score'])
})
it('keeps ordinary cricket banter and catches disguised abuse and spam', () => {
  for (const t of ['what a hit', 'kill it', 'bowler got smashed', 'kya shot hai'])
    expect(localModerate(t).allowed).toBe(true)
  for (const t of [
    'you are a b1tch',
    'I will kill you',
    'chutiya',
    'मादरचोद',
    'aaaaaaaaaaaaa',
    'buy followers',
  ])
    expect(localModerate(t).allowed).toBe(false)
})
