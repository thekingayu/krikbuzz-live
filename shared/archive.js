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
  if (!g.completed) return 'Stopped early'
  if (![g.mumbai, g.delhi].every(Number.isInteger)) return 'Final score unavailable'
  if (g.mumbai === g.delhi) return 'Match tied'
  if (g.mumbai > g.delhi) {
    const runs = g.mumbai - g.delhi
    return 'Mumbai won by ' + runs + (runs === 1 ? ' run' : ' runs')
  }
  const wickets = g.delWickets ?? g.delhiWickets
  if (!Number.isInteger(wickets) || wickets < 0 || wickets >= 10) return 'Delhi won'
  return 'Delhi won by ' + (10 - wickets) + (wickets === 9 ? ' wicket' : ' wickets')
}
