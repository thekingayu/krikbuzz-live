import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it, vi } from 'vitest'
import { AnalysisPage, LivePulse, ScoreRibbon } from '../client/DataPages.jsx'
import { aggregate, inningsStats, form } from '../shared/analysis.js'
import { settings } from '../server/config.js'
import { repository } from '../server/repository.js'
const cfg = { ...settings({}), dbPath: ':memory:' }
it('renders live batting and bowling data, both analysis views and a compact score ribbon', () => {
  const repo = repository(cfg)
  vi.stubGlobal('location', { search: '' })
  try {
    for (const x of [0.97, 0.9, 0.2, 0.5, 0.2, 0.5, 0.9, 0.2]) repo.tick(() => x)
    const m = repo.snapshot(),
      balls = repo.history('demo')
    const render = (component, props) => renderToStaticMarkup(React.createElement(component, props))
    const players = render(AnalysisPage, { page: 'players', m, balls })
    expect(players).toContain('Aarav Sharma')
    expect(players).toContain('Ishaan Patel')
    expect(players).toContain('Boundary share')
    expect(render(AnalysisPage, { page: 'analytics', m, balls })).toContain('Innings phases')
    expect(render(LivePulse, { m, balls })).toContain('Top scorer')
    expect(render(ScoreRibbon, { match: m, status: 'live' })).toContain('live scorecard')
  } finally {
    repo.close()
    vi.unstubAllGlobals()
  }
})
it('reconciles every phase, legal ball, extra and boundary with the stored game', () => {
  const repo = repository(cfg)
  try {
    repo.tick(() => 0.01)
    repo.tick(() => 0.04)
    for (let i = 0; i < 120; i++) repo.tick(() => [0.97, 0.9, 0.5, 0.2][i % 4])
    const m = repo.snapshot(),
      a = inningsStats(repo.history('demo'), 1)
    expect(a.phases.map((x) => x.legal)).toEqual([36, 54, 30])
    expect(a.phases.reduce((n, p) => n + p.runs, 0)).toBe(m.scoreboard.runs)
    expect(a).toMatchObject({
      balls: 122,
      legal: 120,
      extras: 2,
      dots: 30,
      boundaryRuns: 300,
      boundaries: 60,
      rate: m.scoreboard.runRate.toFixed(2),
    })
    expect(a.overs.at(-1).total).toBe(a.runs)
    expect(a.overs.at(-1).cumulativeRate).toBe(m.scoreboard.runRate)
    expect(a.lastFive.legal).toEqual(30)
    expect(aggregate([]).dotShare).toBe(0)
  } finally {
    repo.close()
  }
})
it('separates ties and excludes partial games from the history comparison', () => {
  const { wins, ties } = form([
    { completed: 1, mumbai: 150, delhi: 151 },
    { completed: 0, mumbai: 10, delhi: 0 },
    { completed: 1, mumbai: 99, delhi: 99 },
  ])
  expect(wins).toEqual([0, 1])
  expect(ties).toBe(1)
})
