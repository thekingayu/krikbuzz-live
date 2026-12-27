import { overs, template } from './cricket.js'
import { matchInfo } from './fixtures.js'
export function makeFrames(balls, fixture) {
  let runs = 0,
    wickets = 0,
    legal = 0,
    innings = 0,
    game
  return balls.map((b) => {
    if (innings !== b.innings || game !== b.game) {
      runs = wickets = legal = 0
      innings = b.innings
      game = b.game
    }
    runs += b.total_runs
    wickets += Number(b.wicket)
    legal += Number(b.legal)
    return {
      ...b,
      score: runs + '/' + wickets,
      overs: overs(legal),
      runs,
      team: (fixture || matchInfo(b)).teams[innings - 1],
    }
  })
}
export function duel(balls, batter, bowler) {
  const rows = balls.filter((b) => b.batter === batter && b.bowler === bowler)
  const runs = rows.reduce((sum, b) => sum + b.runs_bat, 0)
  const faced = rows.filter((b) => b.extra_type !== 'wide').length
  const count = (fn) => rows.filter(fn).length
  return {
    batter,
    bowler,
    rows,
    runs,
    faced,
    dots: count((b) => b.legal && !b.total_runs),
    fours: count((b) => b.runs_bat === 4),
    sixes: count((b) => b.runs_bat === 6),
    wickets: count((b) => b.wicket && b.wicket_kind !== 'run out'),
    strikeRate: faced ? ((100 * runs) / faced).toFixed(1) : '—',
  }
}
export function callout(b, mode, lang) {
  if (!b || !mode) return ''
  if (mode === 'highlights' && !b.wicket && b.runs_bat < 4) return ''
  if (mode === 'overs' && (!b.legal || b.ball_in_over !== 6)) return ''
  if (lang === 'hi-IN') {
    if (mode === 'overs')
      return b.over + 1 + ' ओवर के बाद ' + b.score.replace('/', ' रन और ') + ' विकेट।'
    if (b.wicket) return b.dismissed + ' आउट। ' + b.bowler + ' को विकेट।'
    if (b.extra_type) return b.total_runs + ' रन एक्स्ट्रा के साथ।'
    return (
      b.batter +
      (b.runs_bat === 6 ? ' का छक्का!' : b.runs_bat === 4 ? ' का चौका!' : ', ' + b.runs_bat + ' रन।')
    )
  }
  if (mode === 'overs')
    return (
      'After ' + (b.over + 1) + ' overs, ' + b.team + ' are ' + b.score.replace('/', ' for ') + '.'
    )
  if (b.wicket) return b.dismissed + ' is out. Wicket for ' + b.bowler + '.'
  return b.extra_type
    ? template(b)
    : b.batter +
        ', ' +
        (b.runs_bat === 0 ? 'no run' : b.runs_bat === 1 ? 'one run' : b.runs_bat + ' runs') +
        '.'
}
