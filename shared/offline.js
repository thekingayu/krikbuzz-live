import { matchScope, historicalQuestion, withMatch } from './archive.js'
import {
  fixtureFact,
  normalizeQuestion,
  parse,
  allowedQuestion,
  getFact,
  refusal,
  hindiAnswer,
} from './questions.js'

// A read-only counterpart of the two repository queries used by the fact builder.
export function localSource(saved) {
  const rows = (m, innings) =>
    saved.filter((b) => b.game === m.game && b.seq <= m.seq && (!innings || b.innings === innings))
  return {
    lastWicket: (m, innings) => rows(m, innings).findLast((b) => b.wicket),
    totals(m, innings, from = 0, to = 19) {
      const scoped = rows(m, innings).filter((b) => b.over >= from && b.over <= to)
      const sum = (field) => scoped.reduce((n, b) => n + Number(b[field]), 0)
      const count = (fn) => scoped.filter(fn).length
      const extra = (type) => count((b) => b.extra_type === type)
      return {
        runs: sum('total_runs'),
        deliveries: scoped.length,
        legal: sum('legal'),
        wickets: sum('wicket'),
        fours: count((b) => b.runs_bat === 4),
        sixes: count((b) => b.runs_bat === 6),
        extras: sum('extras'),
        wides: extra('wide'),
        noBalls: extra('noball'),
        byes: extra('bye'),
        legByes: extra('legbye'),
        dots: count((b) => b.legal && !b.total_runs),
      }
    },
  }
}
export function cachedAnswer(m, balls, question, lang, selected, archive = []) {
  const scope = matchScope(question, selected)
  if (scope.invalid) return refusal
  const past = scope.offset || (scope.game && scope.game !== m.game)
  if (past) {
    const record = scope.offset
      ? archive.find((g) => g.relative === scope.offset && g.forGame === m.game)
      : archive.find((g) => g.game === scope.game)
    if (!record) return 'This match is not saved offline. Reconnect to search the archive.'
    m = record
    balls = m.balls
  }
  const fixture = fixtureFact(scope.question, m)
  if (fixture) return past ? withMatch(fixture, m.game) : fixture
  const raw = normalizeQuestion(scope.question, m)
  if (!raw) return refusal
  const q = historicalQuestion(raw, past)
  const { intent, name } = parse(q, m)
  if (!allowedQuestion(intent, name, q)) return refusal
  const repo = localSource(balls)
  const fact = getFact(intent, m, repo, q, name)
  if (!fact) return refusal
  const final =
    lang === 'hi-IN' || /[\u0900-\u097f]/.test(question)
      ? hindiAnswer(intent, m, repo, q) || fact
      : fact
  return past ? withMatch(final, m.game) : final
}
