import { overs } from './cricket.js'

export function aggregate(rows) {
  const sum = (key) => rows.reduce((a, x) => a + Number(x[key]), 0)
  const runs = sum('total_runs'),
    legal = sum('legal'),
    wickets = sum('wicket')
  const fours = rows.filter((b) => b.runs_bat === 4).length,
    sixes = rows.filter((b) => b.runs_bat === 6).length
  const dots = rows.filter((b) => b.legal && b.total_runs === 0).length
  const boundaryRuns = fours * 4 + sixes * 6
  return {
    runs,
    legal,
    wickets,
    fours,
    sixes,
    boundaryRuns,
    extras: sum('extras'),
    dots,
    boundaries: fours + sixes,
    balls: rows.length,
    overs: overs(legal),
    dotShare: legal ? Math.round((100 * dots) / legal) : 0,
    boundaryShare: runs ? Math.round((100 * boundaryRuns) / runs) : 0,
    rate: legal ? ((6 * runs) / legal).toFixed(2) : '—',
  }
}
export function inningsStats(balls, n) {
  const rows = balls.filter((x) => x.innings === n)
  const groups = []
  let runs = 0,
    wickets = 0,
    legal = 0
  for (const b of rows) {
    const o = (groups[b.over] ??= { rows: [], number: b.over + 1 })
    o.rows.push(b)
    runs += b.total_runs
    wickets += Number(b.wicket)
    legal += Number(b.legal)
    o.total = runs
    o.lost = wickets
    o.rate = legal ? Number(((6 * runs) / legal).toFixed(2)) : 0
  }
  const overs = groups.map((o) => ({ ...o, ...aggregate(o.rows), cumulativeRate: o.rate }))
  const phases = [
    ['Powerplay', 1, 6],
    ['Middle', 7, 15],
    ['Death', 16, 20],
  ].map(([label, start, end]) => ({
    label,
    start,
    end,
    ...aggregate(rows.filter((b) => b.over + 1 >= start && b.over + 1 <= end)),
  }))
  return {
    ...aggregate(rows),
    rows,
    overs,
    phases,
    lastFive: aggregate(overs.slice(-5).flatMap((o) => o.rows)),
  }
}
export function leaders(s) {
  const sets = [s.first, s].filter(Boolean)
  return {
    batters: sets
      .flatMap((o) => o.batters.map((p) => ({ ...p, side: o.innings - 1 })))
      .sort((a, b) => b.runs - a.runs || b.strikeRate - a.strikeRate),
    bowlers: sets
      .flatMap((o) => o.bowlers.map((p) => ({ ...p, side: 2 - o.innings })))
      .sort((a, b) => b.wickets - a.wickets || a.economy - b.economy),
  }
}
export function form(games) {
  const complete = games.filter((g) => g.completed)
  const wins = [
    complete.filter((g) => g.mumbai > g.delhi).length,
    complete.filter((g) => g.delhi > g.mumbai).length,
  ]
  return { complete, wins, ties: complete.length - wins[0] - wins[1] }
}
