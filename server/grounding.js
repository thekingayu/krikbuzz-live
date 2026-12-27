import { playerNames } from '../shared/fixtures.js'

// Keep quantities in order. Merely matching a set would permit swapping wickets and runs.
const tokens = (s) =>
  s
    .toLowerCase()
    .match(
      /-?\d+(?:\.\d+)?|\b(?:zero|one|two|three|four|five|six|seven|eight|nine|ten|dozen|hundred|thousand|million|billion|half|twice|triple)\b/g,
    ) || []
const numbers = (s) => tokens(s).join('|')
export function safeFact(line, fact) {
  if (
    typeof line !== 'string' ||
    !line.trim() ||
    line.length > 240 ||
    /[\r\n<>]|https?:/i.test(line)
  )
    return false
  if (numbers(line) !== numbers(fact)) return false
  if (/%|[^\x00-\x7f\u2010-\u201f]/u.test(line) && !fact.includes(line)) return false
  const order = (s) =>
    playerNames
      .filter((n) => s.includes(n))
      .sort((a, b) => s.indexOf(a) - s.indexOf(b))
      .join('|')
  if (order(line) !== order(fact)) return false
  // Only accept paraphrases which reduce to the same ordered facts. Preserve slashes
  // in scores and decimal points in rates. This also blocks numbers written in words,
  // changes to units, new names, negation and invented lowercase claims.
  const meaning = (s) =>
    s
      .toLowerCase()
      .replace(
        /\b(is the top scorer with|leads the scoring with|tops the scoring with|leads with|led the scoring with|top scored with|top-scored with)\b/g,
        'leads with',
      )
      .replace(/\b(finished on|ended on|closed on|finished at|ended at)\b/g, 'finished on')
      .replace(/\b(required run rate|asking rate)\b/g, 'required rate')
      .replace(/\b(took|claimed|picked up|bagged)\b/g, 'took')
      .replace(/\bfrom\b/g, 'off')
      .replace(/\b(needs|requires)\b/g, 'needs')
      .replace(/\b(need|require)\b/g, 'need')
      .replace(/\b(right now|currently|now|so far)\b/g, '')
      .match(/\d+(?:\.\d+)?|[a-z]+|\/|[-+]\d+/g)
      ?.join(' ')
  return meaning(line) === meaning(fact)
}

export function commentaryInput({
  batter,
  bowler,
  runs_bat,
  extras,
  extra_type,
  wicket,
  wicket_kind,
  dismissed,
}) {
  return { batter, bowler, runs_bat, extras, extra_type, wicket: !!wicket, wicket_kind, dismissed }
}
export function safeCommentary(line, b) {
  if (
    !line ||
    typeof line !== 'string' ||
    line.length > 175 ||
    line.trim().split(/\s+/).length > 20 ||
    /[\r\n<>]|https?:|[^\x20-\x7e\u2010-\u201f]/i.test(line)
  )
    return false
  if (!line.includes(b.batter) && !line.includes(b.bowler)) return false
  if (playerNames.some((n) => n !== b.batter && n !== b.bowler && line.includes(n))) return false
  const text = line.replaceAll(b.batter, '').replaceAll(b.bowler, '').toLowerCase()
  if (
    /(?:mph|km|metres?|records?|century|half.century|milestone|stadium|crowd|previous|last over|third man|cover drive|long on|midwicket|yorker|bouncer|hat.trick|fastest|slowest|first ever|percent|%)/.test(
      text,
    )
  )
    return false
  const words = { zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6 }
  const values = tokens(text).map((v) => words[v] ?? Number(v))
  if (values.some((v) => ![b.runs_bat, b.extras, b.runs_bat + b.extras].includes(v))) return false
  const wicket = /\b(out|wicket|dismissed|bowled|caught|lbw|strikes|breakthrough)\b/.test(text)
  if (wicket !== !!b.wicket) return false
  if (b.wicket)
    return (
      !values.length &&
      ['caught', 'bowled', 'lbw'].every((k) => !text.includes(k) || b.wicket_kind === k)
    )
  if (b.extra_type) {
    const marker = {
      wide: /\bwide\b/,
      noball: /no[ -]?ball/,
      bye: /\bbyes?\b/,
      legbye: /leg[ -]?byes?/,
    }[b.extra_type]
    return marker.test(text)
  }
  if (/\b(wide|byes?|extras?|free.hit|no.ball)\b/.test(text)) return false
  const n = b.runs_bat
  const dot = /\bdot\b|no run|nothing|scoreless/.test(text)
  if (dot !== (n === 0)) return false
  if (
    (n !== 1 && /\bsingle\b/.test(text)) ||
    (n !== 2 && /\bcouple\b/.test(text)) ||
    (n < 4 && /boundary|rope/.test(text))
  )
    return false
  return (
    n === 0 ||
    values.includes(n) ||
    (n === 1 && text.includes('single')) ||
    (n === 2 && text.includes('couple'))
  )
}
