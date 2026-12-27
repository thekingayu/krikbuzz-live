import { matchInfo } from '../shared/fixtures.js'
export { scoreboard } from '../shared/scoreboard.js'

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
    bowler: matchInfo(match).sides[2 - s.innings].xi[10 - (over % 5)],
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
