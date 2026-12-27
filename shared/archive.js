import { competitions, club } from './fixtures.js'
// Resolve relative phrases against completed games, not the numerical game counter.
// A manual reset can create a gap in that counter or leave a partial scorecard.
export function matchScope(raw, selected) {
  let q = raw.normalize('NFKC').toLowerCase().replace(/\s+/g, ' ').trim()
  const patterns = [
    [
      /\b(?:(?:previous|last)(?:\s+match)?\s+(?:to|before)\s+(?:the\s+)?(?:previous|last)|second[ -](?:to[ -])?last|second previous|penultimate)\s+(?:match|game)\b|\b(?:match|game) before (?:the )?last(?: match| game)?\b|\b(?:two|2) (?:matches|games) ago\b|पिछले से पिछल[ेा] मैच|pichle se pichla match/,
      2,
    ],
    [
      /\b(?:previous|last|most recent|prior)\s+(?:match|game)\b|\b(?:one|1) (?:match|game) ago\b|पिछल[ेा] मैच|pichl[ae] match/,
      1,
    ],
  ]
  for (const [pattern, offset] of patterns)
    if (pattern.test(q)) {
      q = q.replace(pattern, ' ')
      if (/\b(?:previous|last match|match \d+|ago|before last)\b/.test(q)) return { invalid: true }
      return { question: q.trim(), offset }
    }
  const numbered = q.match(/\b(?:game|match)\s*(?:no\.?\s*|#\s*)?(\d+)\b/)
  if (numbered) {
    const game = Number(numbered[1])
    const rest = q.replace(numbered[0], ' ').trim()
    return game > 0 && Number.isSafeInteger(game) && !/\b(?:game|match)\s*#?\s*\d+/.test(rest)
      ? { question: rest, game }
      : { invalid: true }
  }
  if (
    /\b(?:previous|past|prior|last \d+ (?:games|matches)|ago|earlier match|last season|previously)\b/.test(
      q,
    )
  )
    return { invalid: true }
  return { question: q, game: selected }
}
export const unavailable = (scope) =>
  scope.offset === 2
    ? 'I need two completed matches to look that up. The archive does not have two yet.'
    : scope.offset === 1
      ? 'No previous match has finished yet. Try again after the next game starts.'
      : 'That match is not in the recorded archive.'
export function historicalQuestion(q, archived) {
  return archived && !/mumbai|delhi|(?:1st|2nd|first|second) innings/.test(q)
    ? q + ' both innings'
    : q
}
export function withMatch(answer, game) {
  return 'Match ' + game + ' · ' + answer
}
export function historyScore(g, i) {
  if (i && !g.completed && g.innings !== 2) return '—'
  const runs = i ? g.delhi : g.mumbai
  const wickets = i ? (g.delWickets ?? g.delhiWickets) : (g.mumWickets ?? g.mumbaiWickets)
  if (!Number.isInteger(runs)) return '—'
  return Number.isInteger(wickets) ? runs + '/' + wickets : String(runs)
}

export function historyResult(g) {
  const [first, second] =
    g.fixture?.id && g.fixture.id !== 'demo' ? g.fixture.teams : ['Mumbai', 'Delhi']
  if (!g.completed) return 'Stopped early'
  if (![g.mumbai, g.delhi].every(Number.isInteger)) return 'Final score unavailable'
  if (g.mumbai === g.delhi) return 'Match tied'
  if (g.mumbai > g.delhi) {
    const runs = g.mumbai - g.delhi
    return first + ' won by ' + runs + (runs === 1 ? ' run' : ' runs')
  }
  const wickets = g.delWickets ?? g.delhiWickets
  if (!Number.isInteger(wickets) || wickets < 0 || wickets >= 10) return second + ' won'
  return second + ' won by ' + (10 - wickets) + (wickets === 9 ? ' wicket' : ' wickets')
}
export function standings(id, games) {
  const entries = new Map(
    competitions[id].codes.map((code) => [
      code,
      { code, name: club(code).name, played: 0, won: 0, lost: 0, tied: 0, points: 0 },
    ]),
  )
  for (const game of games) {
    if (!game.completed || ![game.mumbai, game.delhi].every(Number.isInteger)) continue
    const [a, b] = game.fixture.sides.map((t) => entries.get(t.code))
    if (!a || !b) continue
    a.played++
    b.played++
    if (game.mumbai === game.delhi) {
      a.tied++
      b.tied++
      a.points++
      b.points++
    } else {
      const [winner, loser] = game.mumbai > game.delhi ? [a, b] : [b, a]
      winner.won++
      winner.points += 2
      loser.lost++
    }
  }
  return [...entries.values()].sort(
    (a, b) => b.points - a.points || b.won - a.won || a.name.localeCompare(b.name),
  )
}
