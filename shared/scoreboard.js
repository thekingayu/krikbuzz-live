import { overs } from './cricket.js'
import { matchInfo } from './fixtures.js'
const round = (x) => Number(x.toFixed(2))
export function scoreboard(balls, innings = 1, fixture = matchInfo(balls[0])) {
  const { teams, sides } = fixture
  const squads = sides.map((t) => t.xi)
  const rows = balls.filter((b) => b.innings === innings)
  const first = innings === 2 ? scoreboard(balls, 1, fixture) : null
  const target = first ? first.runs + 1 : null
  const batting = squads[innings - 1],
    fielding = squads[2 - innings]
  let runs = 0,
    legalBalls = 0,
    wickets = 0,
    extras = 0,
    partnership = { runs: 0, balls: 0, byPlayer: {} }
  let striker = batting[0],
    nonStriker = batting[1]
  const bats = {},
    bowl = {},
    byOver = [],
    fall = []
  const batter = (name) =>
    (bats[name] ??= { name, runs: 0, balls: 0, fours: 0, sixes: 0, out: null })
  for (const b of rows) {
    const hit = batter(b.batter)
    const arm = (bowl[b.bowler] ??= { name: b.bowler, balls: 0, runs: 0, wickets: 0, maidens: 0 })
    const o = (byOver[b.over] ??= { runs: 0, balls: 0, wickets: 0, bowler: b.bowler, charged: 0 })
    const n = b.runs_bat + b.extras
    const charged = b.runs_bat + (['wide', 'noball'].includes(b.extra_type) ? b.extras : 0)
    runs += n
    extras += b.extras
    o.runs += n
    o.charged += charged
    hit.runs += b.runs_bat
    arm.runs += charged
    if (b.runs_bat === 4) hit.fours++
    if (b.runs_bat === 6) hit.sixes++
    if (b.extra_type !== 'wide') hit.balls++
    if (b.legal) {
      arm.balls++
      legalBalls++
      partnership.balls++
      o.balls++
    }
    partnership.runs += n
    partnership.byPlayer[b.batter] = (partnership.byPlayer[b.batter] || 0) + b.runs_bat
    if (b.wicket) {
      wickets++
      o.wickets++
      if (b.wicket_kind !== 'run out') arm.wickets++
      batter(b.dismissed).out = b.wicket_kind + ' · ' + b.bowler
      fall.push({ runs, wickets, overs: overs(legalBalls), name: b.dismissed })
      striker = batting[wickets + 1] || null
      partnership = { runs: 0, balls: 0, byPlayer: {} }
    } else if ((n - Number(['wide', 'noball'].includes(b.extra_type))) % 2)
      [striker, nonStriker] = [nonStriker, striker]
    if (b.legal && legalBalls % 6 === 0) {
      if (!o.charged) arm.maidens++
      ;[striker, nonStriker] = [nonStriker, striker]
    }
  }
  const finished = legalBalls >= 120 || wickets >= 10 || (target !== null && runs >= target)
  if (!finished) {
    batter(striker)
    batter(nonStriker)
  }
  const bowlers = Object.values(bowl).map((p) => ({
    ...p,
    overs: overs(p.balls),
    economy: p.balls ? round((p.runs * 6) / p.balls) : 0,
  }))
  const batters = Object.values(bats).map((p) => ({
    ...p,
    strikeRate: p.balls ? round((p.runs * 100) / p.balls) : 0,
  }))
  const ballsLeft = 120 - legalBalls,
    need = target ? Math.max(0, target - runs) : 0
  const runRate = legalBalls ? round((runs * 6) / legalBalls) : 0
  const requiredRate = target && ballsLeft && !finished ? round((need * 6) / ballsLeft) : null
  // Blend scoring pace with a six-over prior at 8 runs per over.
  const estimatedRate = Math.max(3.5, ((runs + 48) / (legalBalls + 36)) * 6 - wickets * 0.32)
  const projected = finished ? runs : Math.round(runs + (ballsLeft / 6) * estimatedRate)
  const advantage = target
    ? (need - (ballsLeft * (8.4 - wickets * 0.34)) / 6) / Math.max(5, Math.sqrt(ballsLeft) * 1.6)
    : (projected - 160) / 22
  const probability =
    innings === 2 && finished
      ? need === 0
        ? 0
        : need === 1
          ? 50
          : 100
      : Math.max(1, Math.min(99, Math.round(100 / (1 + Math.exp(-advantage)))))
  const result =
    innings === 2 && finished
      ? !need
        ? teams[1] + ' won by ' + (10 - wickets) + ' wickets'
        : need === 1
          ? 'Match tied'
          : teams[0] + ' won by ' + (need - 1) + ' runs'
      : null
  return {
    freeHit: rows.findLast((b) => b.extra_type !== 'wide')?.extra_type === 'noball',
    innings,
    team: teams[innings - 1],
    runs,
    wickets,
    overs: overs(legalBalls),
    legalBalls,
    extras,
    runRate,
    target,
    requiredRate,
    projected,
    need,
    ballsLeft,
    finished,
    result,
    probability,
    striker,
    nonStriker,
    bowler: rows.at(-1)?.bowler || fielding[10],
    batters,
    bowlers,
    byOver,
    partnership,
    fall,
    currentOver: rows.filter((b) => b.over === rows.at(-1)?.over),
    lastSix: rows.slice(-6),
    first,
  }
}
