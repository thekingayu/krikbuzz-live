import React, { useEffect, useState } from 'react'
import {
  ArrowRight,
  ArrowUpRight,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Clock3,
  Globe2,
  MapPin,
  Trophy,
  Users,
} from 'lucide-react'
import { club, channels, competitions, fixtureFor, matchInfo, matchUrl } from '../shared/fixtures'
import { historyResult, historyScore } from '../shared/archive'
import { Team, Modal, Resource } from './common'
import { matchId, useResource } from './live'
import './fixtures.css'

const leagues = [...channels.slice(1), 'demo']
const dateText = (value, options) => new Date(value).toLocaleString(undefined, options)
const time = (value) => dateText(value, { hour: '2-digit', minute: '2-digit' })
const day = (value) =>
  dateText(value, { weekday: 'short', day: 'numeric', month: 'long', year: 'numeric' })
const vs = (f) => f.sides.map((t) => t.code).join(' v ')
function Venue({ fixture: f }) {
  return (
    <span className="ground">
      <MapPin size={14} />
      {f.venue}
    </span>
  )
}
function Lineups({ fixture }) {
  const [open, setOpen] = useState(null)
  return (
    <>
      <button
        className="xi-link"
        onClick={() => setOpen(fixture)}
        aria-label={'Playing XIs · ' + vs(fixture)}
      >
        <Users size={16} />
        Playing XIs
      </button>
      {open && (
        <Modal wide title={vs(open) + ' · Playing XIs'} close={() => setOpen(null)}>
          <div className="xi-detail">
            <p>
              {open.competition} · Match {open.game} · Season {open.season}
            </p>
            <Venue fixture={open} />
            <div className="xi-grid">
              {open.sides.map((team) => (
                <section key={team.code}>
                  <h3>
                    <Team team={team} />
                    {team.name}
                  </h3>
                  <ol>
                    {team.xi.map((name, i) => (
                      <li key={name}>
                        <small>{String(i + 1).padStart(2, '0')}</small>
                        {name}
                        {team.captain === i && <abbr title="Captain">C</abbr>}
                        {team.keeper === i && <abbr title="Wicketkeeper">WK</abbr>}
                      </li>
                    ))}
                  </ol>
                </section>
              ))}
            </div>
            <p>
              {open.id === 'demo'
                ? 'Fictional teams and players.'
                : 'Representative batting orders from ' +
                  (open.id === 'bbl'
                    ? '2024–25 Big Bash'
                    : open.id === 'ipl'
                      ? '2024 IPL'
                      : '2024 international') +
                  ' squads. Roles and match events are simulated.'}
            </p>
          </div>
        </Modal>
      )}
    </>
  )
}
export function CompetitionBar({ fixture }) {
  useEffect(() => {
    const active = document.querySelector('.comp-bar a[aria-current]')
    if (active && active.offsetLeft + active.offsetWidth > active.parentElement.clientWidth)
      active.parentElement.scrollLeft = active.offsetLeft - 30
  }, [])
  return (
    <div className="comp-bar">
      <div className="comp-list" role="group" aria-label="Switch competition">
        <a className="all-games" href={matchUrl('matches', matchId)}>
          <CalendarDays size={17} />
          All matches
        </a>
        {leagues.map((id) => (
          <a
            key={id}
            href={matchUrl('live', id)}
            aria-current={id === matchId ? 'true' : undefined}
          >
            {competitions[id].label}
          </a>
        ))}
      </div>
      <div className="xi-bar">
        <span className="sim-tag">Simulation</span>
        <Venue fixture={fixture} />
        <Lineups fixture={fixture} />
      </div>
    </div>
  )
}
function Filter({ value, choose }) {
  return (
    <div className="comp-list filter-leagues" role="group" aria-label="Filter by competition">
      {['', ...leagues].map((id) => (
        <button key={id} onClick={() => choose(id)} aria-pressed={value === id}>
          {id ? competitions[id].label : 'All competitions'}
        </button>
      ))}
    </div>
  )
}
function Title({ history }) {
  return (
    <div className="fixture-title">
      <div>
        <small>
          <Globe2 size={15} />
          Simulated T20 cricket
        </small>
        <h2>{history ? 'Match history' : 'Matches'}</h2>
      </div>
      <a className="secondary" href={matchUrl(history ? 'matches' : 'history', matchId)}>
        {history ? 'Fixtures' : 'Results'}
        <ArrowUpRight size={17} />
      </a>
    </div>
  )
}
function Card({ row, mode }) {
  const f = matchInfo(row),
    archived = mode === 'result',
    next = mode === 'next'
  const s = row.scoreboard
  const score = (i) => {
    if (archived) return historyScore(row, i)
    if (next || !s || row.status === 'ready') return ''
    const a = i === 0 ? s.first || row.first || s : s.innings === 2 ? s : null
    return a ? (
      <>
        {a.runs}/{a.wickets} <small>({a.overs})</small>
      </>
    ) : (
      '—'
    )
  }
  const status = archived
    ? row.completed
      ? 'Final'
      : 'Partial'
    : next
      ? 'Up next'
      : row.status === 'ready'
        ? 'Ready'
        : row.status === 'paused'
          ? 'Paused'
          : s.result || row.result
            ? 'Final'
            : 'Live'
  return (
    <article className="panel history-card fixture-card">
      <div className="game-name">
        <span>
          <Trophy size={15} />
          {f.competition}
        </span>
        <strong className={'game-state state-' + status.toLowerCase().replace(' ', '-')}>
          {status}
        </strong>
      </div>
      <div className="round">
        Season {f.season} · Round {f.round} · Match {f.game}
      </div>
      {f.sides.map((t, i) => (
        <div key={t.code} className="game-team">
          <Team team={t} />
          {t.name}
          <b>{score(i)}</b>
        </div>
      ))}
      <p className="outcome">
        {archived
          ? historyResult(row)
          : next
            ? 'Follows match ' + (f.game - 1)
            : s?.result ||
              row.result ||
              (row.status === 'ready'
                ? 'Open to start the match'
                : s?.innings === 2
                  ? 'Second innings'
                  : 'First innings')}
      </p>
      <Venue fixture={f} />
      {archived && (
        <span className="game-time">
          <Clock3 size={14} />
          {time(row.startedAt)} – {time(row.endedAt)}
        </span>
      )}
      <div className="game-links">
        <Lineups fixture={f} />
        {archived ? (
          <>
            {['analytics', 'players', 'ask'].map((route) => (
              <a key={route} href={matchUrl(route, f.id, f.game)}>
                {route[0].toUpperCase() + route.slice(1)}
              </a>
            ))}
          </>
        ) : (
          <a href={matchUrl('live', f.id)}>
            {next ? 'Current match' : 'Match centre'}
            <ArrowRight size={16} />
          </a>
        )}
      </div>
    </article>
  )
}
export function Matches({ m }) {
  const data = useResource('/matches')
  const [id, choose] = useState('')
  const [offset, setOffset] = useState(0)
  useEffect(() => {
    const refresh = () => {
      if (!document.hidden) data.retry()
    }
    const timer = setInterval(refresh, 10000)
    document.addEventListener('visibilitychange', refresh)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [data.retry])
  return (
    <>
      <Title />
      <Filter
        value={id}
        choose={(id) => {
          choose(id)
          setOffset(0)
        }}
      />
      <Resource state={data}>
        {(rows) => {
          const games = leagues
            .filter((k) => !id || id === k)
            .map((k) => (k === matchId && m ? m : rows.find((x) => x.id === k)))
            .filter(Boolean)
          const upcoming = games.flatMap((row) =>
            Array.from({ length: id ? 3 : 1 }, (_, i) =>
              fixtureFor(row.id, row.game + 1 + i + offset),
            ),
          )
          return (
            <>
              <h3 className="fixture-group">Current matches</h3>
              <div className="history-grid">
                {games.map((row) => (
                  <Card key={row.id} row={row} />
                ))}
              </div>
              <h3 className="fixture-group">
                Upcoming{' '}
                <span className="fixture-pager">
                  <button
                    className="icon"
                    aria-label="Earlier fixtures"
                    disabled={!offset}
                    onClick={() => setOffset((n) => n - (id ? 3 : 1))}
                  >
                    <ChevronLeft size={18} />
                  </button>
                  <button
                    className="icon"
                    aria-label="Later fixtures"
                    onClick={() => setOffset((n) => n + (id ? 3 : 1))}
                  >
                    <ChevronRight size={18} />
                  </button>
                </span>
              </h3>
              <div className="history-grid">
                {upcoming.map((fixture) => (
                  <Card key={fixture.id + '-' + fixture.game} row={{ fixture }} mode="next" />
                ))}
              </div>
            </>
          )
        }}
      </Resource>
    </>
  )
}
export function Results({ game }) {
  const [id, choose] = useState('')
  const [stack, move] = useState([])
  const [season, setSeason] = useState(0)
  const [status, setStatus] = useState('All')
  const ranked = id && id !== 'demo'
  const table = useResource(
    ranked ? '/matches/' + id + '/standings' + (season ? '?season=' + season : '') : null,
    game,
  )
  const pickSeason = (n) => {
    setSeason(n)
    move([])
  }
  const cursor = stack.at(-1)
  const params = new URLSearchParams()
  if (id) params.set('competition', id)
  if (season) params.set('season', season)
  if (status !== 'All') params.set('status', status.toLowerCase())
  if (cursor) {
    params.set('before', cursor.endedAt)
    params.set('afterId', cursor.id)
  }
  const url = '/archive?' + params
  return (
    <>
      <Title history />
      <Filter
        value={id}
        choose={(k) => {
          choose(k)
          pickSeason(0)
          table.setData(null)
        }}
      />
      {ranked && (
        <Resource state={table}>
          {({ current, season: active, table: rows }) => (
            <div className="panel ranking">
              <div className="history-controls">
                <h3>
                  <Trophy size={16} />
                  Season {active} standings
                </h3>
                <select
                  value={season}
                  onChange={(e) => pickSeason(Number(e.target.value))}
                  aria-label="Filter results by season"
                >
                  <option value={0}>All seasons</option>
                  {Array.from({ length: current }, (_, i) => (
                    <option key={i} value={current - i}>
                      Season {current - i}
                    </option>
                  ))}
                </select>
              </div>
              <details>
                <summary>
                  {!rows[0].points
                    ? 'No points awarded yet'
                    : rows[0].points === rows[1].points
                      ? 'Level on ' + rows[0].points + (rows[0].points === 1 ? ' point' : ' points')
                      : rows[0].name + ' lead with ' + rows[0].points + ' points'}{' '}
                  · View table
                </summary>
                <table>
                  <thead>
                    <tr>
                      <th>Team</th>
                      {['Played', 'Won', 'Lost', 'Tied', 'Points'].map((n) => (
                        <th key={n}>
                          <abbr title={n}>{n === 'Points' ? 'Pts' : n[0]}</abbr>
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((row) => (
                      <tr key={row.code}>
                        <td>
                          <span>
                            <Team team={club(row.code)} />
                            {row.name}
                          </span>
                        </td>
                        <td>{row.played}</td>
                        <td>{row.won}</td>
                        <td>{row.lost}</td>
                        <td>{row.tied}</td>
                        <td>
                          <b>{row.points}</b>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <p>2 points per win · 1 per tie · Partial matches excluded</p>
              </details>
            </div>
          )}
        </Resource>
      )}
      <div className="history-controls">
        <div className="switcher">
          {['All', 'Completed', 'Partial'].map((label) => (
            <button
              key={label}
              aria-pressed={status === label}
              onClick={() => {
                setStatus(label)
                move([])
              }}
            >
              {label}
            </button>
          ))}
        </div>
        <small>Newest first · Local time</small>
      </div>
      <Archive key={url} url={url} game={game} stack={stack} move={move} />
    </>
  )
}
function Archive({ url, game, stack, move }) {
  const data = useResource(url, game)
  return (
    <Resource state={data}>
      {(rows) => {
        const groups = new Map()
        for (const row of rows) {
          const date = day(row.endedAt)
          if (!groups.has(date)) groups.set(date, [])
          groups.get(date).push(row)
        }
        return (
          <>
            {groups.size === 0 && (
              <section className="panel empty">No matches for this selection yet.</section>
            )}
            {[...groups].map(([date, list]) => (
              <section key={date}>
                <h3 className="fixture-group">
                  <CalendarDays size={18} />
                  {date}
                </h3>
                <div className="history-grid">
                  {list.map((row) => (
                    <Card row={row} mode="result" key={row.id + '-' + row.game} />
                  ))}
                </div>
              </section>
            ))}
            {(!!stack.length || rows.length === 12) && (
              <div className="page-controls">
                <button
                  className="secondary"
                  disabled={!stack.length}
                  onClick={() => move(stack.slice(0, -1))}
                >
                  <ChevronLeft size={16} />
                  Newer
                </button>
                <button
                  className="secondary"
                  disabled={rows.length < 12}
                  onClick={() => move([...stack, rows.at(-1)])}
                >
                  Older
                  <ChevronRight size={16} />
                </button>
              </div>
            )}
          </>
        )
      }}
    </Resource>
  )
}
