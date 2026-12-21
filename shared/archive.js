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
  return archived && !/mumbai|delhi|(?:1st|2nd|first|second) innings/.test(q) ? q + ' both innings' : q
}
export function withMatch(answer, game) {
  return 'Match ' + game + ' · ' + answer
}
