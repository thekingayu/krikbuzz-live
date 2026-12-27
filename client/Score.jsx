import React, { useState } from 'react'
import {
  Share2,
  Download,
  TrendingUp,
  Info,
  Users,
  MapPin,
  CheckCircle2,
  ChartNoAxesCombined,
} from 'lucide-react'
import { useFixture } from './common'
import { Heading, Team, Player, Chip, Bat, Modal, Link } from './common'
import { api, path } from './live'
export function Hero({ match: m, status, notify, bursts, share }) {
  const { teams, venue, competition } = useFixture()
  const s = m.scoreboard
  const label =
    status === 'polling'
      ? 'syncing'
      : status !== 'live'
        ? status
        : m.status === 'paused'
          ? 'paused'
          : s.finished
            ? s.result
              ? 'final'
              : 'interval'
            : 'live'
  const score = (i) => (i === 0 ? s.first || s : s.innings === 2 ? s : null)
  const react = (emoji) => api(path + '/reactions', { emoji }).catch((e) => notify(e.message))
  function side(i) {
    const a = score(i)
    return (
      <div className={'side side-' + i}>
        <Team i={i} />
        <div className="team-copy">
          <h2>{teams[i]}</h2>
          {a ? (
            <div className="total">
              {a.runs}/{a.wickets} <span>({a.overs})</span>
            </div>
          ) : (
            <div className="waiting">Yet to bat</div>
          )}
        </div>
      </div>
    )
  }
  return (
    <section className="hero" aria-label="Live match score">
      <div className="arena">
        <div className="meta">
          <span className={'live-pill ' + label}>
            <i />
            {label}
          </span>
          <span>{competition}</span>
          <b />
          Match {String(m.game).padStart(2, '0')}
          <b className="venue" />
          <span className="venue">
            <MapPin size={14} />
            {venue}
          </span>
        </div>
        <button
          className="icon share"
          onClick={share}
          title="Share scorecard"
          aria-label="Share scorecard"
        >
          <Share2 size={18} />
        </button>
        <div className="contest" aria-live="polite" aria-atomic="true">
          {side(0)}
          <span className="versus">VS</span>
          {side(1)}
        </div>
        <p className="situation">
          {!s.result && <Bat size={17} />}
          {s.freeHit && !s.finished && <strong className="free-hit">Free hit</strong>}
          {s.result ||
            (s.target
              ? teams[1] + ' need ' + s.need + ' runs from ' + s.ballsLeft + ' balls'
              : s.finished
                ? 'Innings break · ' + teams[1] + ' need ' + (s.runs + 1) + ' to win'
                : teams[0] + ' won the toss and elected to bat')}
        </p>
      </div>
      <div className="strip">
        <div className="rates">
          <span>
            CRR <strong>{s.runRate.toFixed(2)}</strong>
          </span>
          {s.target ? (
            <>
              <span>
                RRR <strong>{s.requiredRate?.toFixed(2) ?? '—'}</strong>
              </span>
              <span>
                Target <strong>{s.target}</strong>
              </span>
            </>
          ) : (
            <span>
              Projected <strong>{s.finished ? s.runs : s.projected}</strong>
            </span>
          )}
        </div>
        <div className="recent">
          <span>Last 6 balls</span>
          <div className="flex gap-2">
            {s.lastSix.map((b) => (
              <Chip b={b} key={b.seq} />
            ))}
            {Array.from({ length: 6 - s.lastSix.length }, (_, i) => (
              <span className="chip ghost" key={i}>
                ·
              </span>
            ))}
          </div>
        </div>
        <div className="reactions">
          {['🔥', '🏏', '😱'].map((emoji, i) => (
            <button
              key={emoji}
              onClick={() => react(emoji)}
              aria-label={['Fire', 'Great hit', 'Surprised'][i]}
            >
              {emoji}
            </button>
          ))}
          {bursts.map((b) => (
            <span className="burst" key={b.id} style={{ left: b.offset + '%' }}>
              {b.emoji}
              {b.count > 1 ? ' ×' + b.count : ''}
            </span>
          ))}
        </div>
      </div>
    </section>
  )
}
function Table({ s, bowling, full }) {
  let players = bowling ? s.bowlers : s.batters
  const active = bowling ? s.bowler : s.striker
  if (!full) players = players.filter((p) => (bowling ? p.name === active : !p.out))
  if (!players.length && bowling && !s.legalBalls)
    players = [{ name: s.bowler, overs: '0.0', maidens: 0, runs: 0, wickets: 0, economy: 0 }]
  if (!players.length) return null
  const heads = bowling
    ? ['Bowler', 'O', 'M', 'R', 'W', 'Econ']
    : ['Batter', 'R', 'B', '4s', '6s', 'SR']
  return (
    <table className="stats">
      <thead>
        <tr>
          {heads.map((h) => (
            <th key={h}>{h}</th>
          ))}
        </tr>
      </thead>
      <tbody>
        {players.map((p) => (
          <tr key={p.name}>
            <th scope="row">
              <div className="person">
                <Player name={p.name} />
                <div>
                  {p.name}
                  {active === p.name && !bowling && !s.finished && (
                    <span className="striker" title="On strike">
                      {' '}
                      *
                    </span>
                  )}
                  {full && <small>{p.out || (!bowling ? 'Not out' : '')}</small>}
                </div>
              </div>
            </th>
            {(bowling
              ? [p.overs, p.maidens, p.runs, p.wickets, p.economy.toFixed(2)]
              : [p.runs, p.balls, p.fours, p.sixes, p.strikeRate.toFixed(2)]
            ).map((v, i) => (
              <td key={i} className={i === (bowling ? 3 : 0) ? 'bold' : ''}>
                {v}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  )
}
export function Scorecard({ s, rail, download }) {
  const [full, setFull] = useState(false)
  const pair = s.partnership
  const a = pair.byPlayer[s.striker] || 0,
    b = pair.byPlayer[s.nonStriker] || 0
  return (
    <section className="panel scorecard">
      <Heading icon={Bat} right={<Link onClick={() => setFull(true)}>Full scorecard</Link>}>
        Scorecard
      </Heading>
      <Table s={s} />
      <Table s={s} bowling />
      <div className="pair">
        <Users size={17} />
        Partnership{' '}
        <b>
          {pair.runs} <span>({pair.balls})</span>
        </b>
        <span
          className="pairline"
          title={(s.striker || '') + ' ' + a + ' · ' + (s.nonStriker || '') + ' ' + b}
        >
          <i style={{ width: (a + b ? (a / (a + b)) * 100 : 50) + '%' }} />
        </span>
      </div>
      {rail}
      {full && (
        <Modal title="Full scorecard" wide close={() => setFull(false)}>
          <button className="secondary mx-4 mt-4" onClick={download}>
            <Download size={16} /> Save score as PNG
          </button>
          {[s.first, s].filter(Boolean).map((x) => (
            <div className="innings" key={x.innings}>
              <h3>
                <Team i={x.innings - 1} />
                {x.team}
                <b className="ml-auto">
                  {x.runs}/{x.wickets} ({x.overs})
                </b>
              </h3>
              <Table s={x} full />
              <div className="flex justify-between p-4 text-sm">
                <span>
                  Extras <b>{x.extras}</b>
                </span>
                <span>
                  Run rate <b>{x.runRate.toFixed(2)}</b>
                </span>
              </div>
              <Table s={x} full bowling />
              {!!x.fall.length && (
                <p className="p-4 text-sm">
                  <b>Fall of wickets</b>
                  <br />
                  {x.fall
                    .map((w) => w.runs + '-' + w.wickets + ' (' + w.name + ', ' + w.overs + ')')
                    .join(' · ')}
                </p>
              )}
            </div>
          ))}
        </Modal>
      )}
    </section>
  )
}
export function Probability({ s }) {
  const { sides } = useFixture()
  const [open, setOpen] = useState(false)
  return (
    <section className="panel odds">
      <Heading
        icon={TrendingUp}
        right={
          <button
            className="icon subtle"
            aria-label="About win probability"
            aria-expanded={open}
            onClick={() => setOpen(!open)}
          >
            <Info size={17} />
          </button>
        }
      >
        Win probability
      </Heading>
      {open && (
        <p className="muted text-sm pb-4">
          An estimate based on scoring pace, balls left and wickets in hand. During a chase it also
          considers the target.
        </p>
      )}
      <div className="prob-label">
        <span>
          <Team i={0} />
          {sides[0].code} <b>{s.probability}%</b>
        </span>
        <span>
          <b>{100 - s.probability}%</b> {sides[1].code} <Team i={1} />
        </span>
      </div>
      <div className="meter">
        <i style={{ width: s.probability + '%' }} />
      </div>
    </section>
  )
}
export function Summary({ rows }) {
  return rows.map((r) => (
    <section className="panel" key={r.innings}>
      <Heading icon={CheckCircle2}>Innings {r.innings} highlights</Heading>
      <ul className="lines">
        {r.highlights.map((x) => (
          <li key={x}>{x}</li>
        ))}
      </ul>
    </section>
  ))
}
export function Charts({ s, balls }) {
  const { sides } = useFixture()
  const [mode, setMode] = useState('Runs by over')
  const sets = [s.first, s].filter(Boolean)
  function series(x) {
    let total = 0,
      count = 0
    return x.byOver.map((o) => {
      total += o.runs
      count += o.balls
      return {
        value:
          mode === 'Worm'
            ? total
            : mode === 'Run rate'
              ? count
                ? (total * 6) / count
                : 0
              : o.runs,
        required:
          x.target && count < 120 ? Math.max(0, ((x.target - total) * 6) / (120 - count)) : 0,
      }
    })
  }
  const data = sets.map(series)
  const high =
    Math.ceil(
      Math.max(10, ...data.flat().flatMap((o) => [o.value, mode === 'Run rate' ? o.required : 0])) /
        4,
    ) * 4
  const y = (n) => 168 - (n / high) * 148,
    x = (i) => 46 + i * 25
  const groups = [
    ['Singles', 1, '#56a7ff'],
    ['Twos', 2, '#b79aff'],
    ['Threes', 3, '#59d6c3'],
    ['Fours', 4, '#bcfa52'],
    ['Sixes', 6, '#ff914f'],
    ['Extras', 0, '#8994aa'],
  ]
  let offset = 0
  const dist = groups.map(([label, n, color]) => {
    const v = balls
      .filter((b) => b.innings === s.innings)
      .reduce((a, b) => a + (n === 0 ? b.extras : b.runs_bat === n ? n : 0), 0)
    const len = (v / (s.runs || 1)) * 100
    offset += len
    return { label, v, len, color, start: offset - len }
  })
  return (
    <section className="panel analytics">
      <Heading icon={ChartNoAxesCombined}>Match insights</Heading>
      <div className="segments">
        {['Runs by over', 'Worm', 'Run rate', 'Distribution'].map((v) => (
          <button key={v} aria-pressed={mode === v} onClick={() => setMode(v)}>
            {v}
          </button>
        ))}
      </div>
      {!s.runs && !s.first ? (
        <p className="empty">Charts start with the first run.</p>
      ) : mode === 'Distribution' ? (
        <div className="distribution">
          <svg viewBox="0 0 120 120">
            {dist.map((d) => (
              <circle
                key={d.label}
                cx="60"
                cy="60"
                r="49"
                pathLength="100"
                stroke={d.color}
                strokeWidth="12"
                fill="none"
                transform="rotate(-90 60 60)"
                strokeDasharray={d.len + ' ' + (100 - d.len)}
                strokeDashoffset={-d.start}
              />
            ))}
            <text x="60" y="66" fontSize="20" fill="currentColor" textAnchor="middle">
              {s.runs}
            </text>
          </svg>
          <div>
            {dist.map((d) => (
              <p key={d.label}>
                <i style={{ background: d.color }} />
                {d.label}
                <strong>{d.v}</strong>
              </p>
            ))}
          </div>
        </div>
      ) : (
        <>
          <svg
            viewBox="0 0 550 198"
            role="img"
            aria-label={mode === 'Runs by over' ? mode : mode + ' by over'}
          >
            {[0, 1, 2, 3, 4].map((i) => (
              <g key={i}>
                <path stroke="var(--border)" d={'M32 ' + y((high * i) / 4) + 'h510'} />
                <text x="26" y={y((high * i) / 4) + 4} textAnchor="end">
                  {(high * i) / 4}
                </text>
              </g>
            ))}
            {[1, 3, 5, 7, 9, 11, 13, 15, 17, 19].map((i) => (
              <text x={x(i)} y={189} textAnchor="middle" key={i}>
                {i + 1}
              </text>
            ))}
            {data.map((a, j) =>
              mode === 'Runs by over' ? (
                a.map((d, i) => (
                  <rect
                    key={j + '-' + i}
                    x={x(i) - 8 + (16 * j) / data.length}
                    width={16 / data.length - 1}
                    y={y(d.value)}
                    height={168 - y(d.value)}
                    rx={2}
                    fill={j ? 'var(--orange)' : 'var(--blue)'}
                  >
                    <title>{'Over ' + (i + 1) + ' · ' + d.value + ' runs'}</title>
                  </rect>
                ))
              ) : (
                <polyline
                  key={j}
                  points={'32,168 ' + a.map((d, i) => x(i) + ',' + y(d.value)).join(' ')}
                  stroke={j ? 'var(--orange)' : 'var(--blue)'}
                  fill="none"
                  strokeWidth={3}
                />
              ),
            )}
            {mode === 'Run rate' && s.first && (
              <polyline
                points={data[1].map((d, i) => x(i) + ',' + y(d.required)).join(' ')}
                stroke="var(--accent)"
                fill="none"
                strokeDasharray="5 4"
                strokeWidth={2}
              />
            )}
          </svg>
          <div className="legend">
            <span>● {sides[0].code}</span>
            {s.first && <span>● {sides[1].code}</span>}
            {mode === 'Run rate' && s.first && <span>┄ Required</span>}
          </div>
        </>
      )}
    </section>
  )
}
