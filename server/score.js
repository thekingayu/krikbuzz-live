import { squads, teams, overs } from '../shared/cricket.js'
const round = (x) => Number(x.toFixed(2))
export function scoreboard(balls, innings = 1) {
  const rows = balls.filter((b) => b.innings === innings)
  const first = innings === 2 ? scoreboard(balls, 1) : null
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
  const batter = (name) => (bats[name] ??= { name, runs: 0, balls: 0, fours: 0, sixes: 0, out: null })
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

export function delivery(match, s, random = Math.random) {
  const over = Math.floor(s.legalBalls / 6)
  const x = random(),
    extra_type =
      x < 0.035 ? 'wide' : x < 0.048 ? 'noball' : x < 0.06 ? 'bye' : x < 0.079 ? 'legbye' : null
  const legal = !['wide', 'noball'].includes(extra_type)
  // A wide or another no-ball carries the free hit forward.
  const wicket = !s.freeHit && !extra_type && x < 0.131
  const y = random()
  const runs_bat =
    wicket || (extra_type && extra_type !== 'noball')
      ? 0
      : y < 0.35
        ? 0
        : y < 0.71
          ? 1
          : y < 0.82
            ? 2
            : y < 0.825
              ? 3
              : y < 0.95
                ? 4
                : 6
  const extras = Number(!!extra_type)
  return {
    seq: match.seq + 1,
    match_id: match.id,
    game: match.game,
    innings: s.innings,
    over,
    ball_in_over: (s.legalBalls % 6) + 1,
    legal: +legal,
    batter: s.striker,
    bowler: squads[2 - s.innings][10 - (over % 5)],
    runs_bat,
    extras,
    extra_type,
    wicket: +wicket,
    wicket_kind: wicket ? ['caught', 'bowled', 'lbw'][Math.floor(random() * 3)] : null,
    dismissed: wicket ? s.striker : null,
    total_runs: runs_bat + extras,
    ts: Date.now(),
  }
}
export function highlights(s) {
  const bat = [...s.batters].sort((a, b) => b.runs - a.runs)[0]
  const bowl = [...s.bowlers].sort((a, b) => b.wickets - a.wickets || a.runs - b.runs)[0]
  return [
    s.team + ' finished on ' + s.runs + '/' + s.wickets + ' in ' + s.overs + ' overs.',
    bat.runs
      ? bat.name + ' led the scoring with ' + bat.runs + ' off ' + bat.balls + '.'
      : 'No batter scored off the bat.',
    bowl.name + ' took ' + bowl.wickets + ' for ' + bowl.runs + ' in ' + bowl.overs + ' overs.',
  ]
}
