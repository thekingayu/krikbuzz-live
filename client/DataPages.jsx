import React, { useState, useMemo } from 'react'
import {
  ArrowUpRight,
  ArrowRight,
  ArrowLeft,
  Activity,
  Flame,
  Users,
  ChartNoAxesCombined,
  Gauge,
  Sparkles,
  ChevronRight,
  Trophy,
  Target,
  Crosshair,
  CircleDot,
  Flag,
  Swords,
} from 'lucide-react'
import { Team, Player, Heading, Chip, Resource, Bat } from './common'
import { Charts, Summary, Probability, Scorecard } from './Score'
import { teams, overs } from '../shared/cricket'
import { aggregate, inningsStats, leaders, form } from '../shared/analysis'
import { path, useResource, read } from './live'
const short = ['MUM', 'DEL']
const colors = ['var(--blue)', 'var(--orange)']
const pad = (n) => String(n).padStart(2, '0')
const gameLink = (page, game) => '/' + page + (game ? '?game=' + game : '')
export function ScoreRibbon({ match: m, status }) {
  const s = m.scoreboard
  const state =
    status === 'live'
      ? m.status === 'paused'
        ? 'Paused'
        : s.result
          ? 'Final'
          : s.finished
            ? 'Break'
            : 'Live'
      : status === 'offline'
        ? 'Offline'
        : 'Syncing'
  return (
    <a
      className="ribbon"
      href="/live"
      aria-label={
        'Go to live scorecard. Match ' +
        m.game +
        ', ' +
        s.team +
        ' ' +
        s.runs +
        ' for ' +
        s.wickets +
        ' after ' +
        s.overs +
        ' overs'
      }
    >
      <em className={'live-pill ' + state.toLowerCase()}>
        <i />
        {state}
      </em>
      <span className="r-tag">Match {pad(m.game)}</span>
      {[s.first || s, s.first ? s : null].map((x, i) => (
        <React.Fragment key={i}>
          {i === 1 && <span className="r-vs">vs</span>}
          <span className="r-team">
            <Team i={i} />
            {short[i]} <b>{x ? x.runs + '/' + x.wickets : '—'}</b> {x && <small>({x.overs})</small>}
          </span>
        </React.Fragment>
      ))}
      <span className="r-situation">
        {s.result ||
          (s.target
            ? 'Delhi need ' + s.need + ' off ' + s.ballsLeft
            : 'Run rate ' + s.runRate.toFixed(2))}
      </span>
      <ChevronRight size={16} />
    </a>
  )
}
function Spark({ data, color = 'var(--accent)' }) {
  const high = Math.max(1, ...data)
  return (
    <svg viewBox="0 0 100 43" aria-hidden className="spark">
      {data.map((d, i) => {
        const h = Math.max(3, (39 * d) / high)
        return (
          <rect
            key={i}
            width="7"
            x={3 + (10 - data.length + i) * 10}
            y={41 - h}
            height={h}
            fill={color}
            opacity={i === data.length - 1 ? 1 : 0.33 + (0.5 * d) / high}
            rx="2.4"
          />
        )
      })}
    </svg>
  )
}
function GaugeRing({ value, color = 'var(--accent)' }) {
  return (
    <svg className="g-ring" viewBox="0 0 66 66" aria-label={value + ' percent'} role="img">
      <circle cx="33" cy="33" r="28" strokeWidth="6" fill="none" stroke="var(--border)" />
      <circle
        cx="33"
        cy="33"
        r="28"
        strokeWidth="6"
        fill="none"
        pathLength="100"
        stroke={color}
        strokeLinecap="round"
        strokeDasharray={value + ' 100'}
        transform="rotate(-90 33 33)"
      />
      <text x="33" y="38" fill="currentColor" textAnchor="middle" fontWeight="700" fontSize="14">
        {value}%
      </text>
    </svg>
  )
}
export function LivePulse({ m, balls }) {
  const s = m.scoreboard
  const a = inningsStats(balls, s.innings)
  const best = leaders(s).batters[0]
  return (
    <section className="pulse" aria-label="Live analytics">
      <a className="panel" href="/analytics">
        <div>
          <small>
            Last {Math.min(5, a.overs.length) || 1} {a.overs.length > 1 ? 'overs' : 'over'} ·{' '}
            {short[s.innings - 1]}
          </small>
          <strong>
            {a.lastFive.runs}
            <em> / {a.lastFive.wickets}</em>
          </strong>
        </div>
        <Spark data={a.overs.slice(-10).map((o) => o.runs)} />
        <ArrowUpRight />
      </a>
      <a className="panel" href="/analytics">
        <div>
          <small>Boundary runs · {short[s.innings - 1]}</small>
          <strong>
            {a.boundaryRuns}
            <em> of {a.runs}</em>
          </strong>
        </div>
        <GaugeRing value={a.boundaryShare} color="var(--blue)" />
        <ArrowUpRight />
      </a>
      <a className="panel" href="/players">
        <div>
          <small>Top scorer · {short[best?.side || 0]}</small>
          <strong className="best">
            {best?.name || 'Yet to bat'}{' '}
            <em>
              {best?.runs || 0} ({best?.balls || 0})
            </em>
          </strong>
        </div>
        {best && <Player name={best.name} />}
        <ArrowUpRight />
      </a>
    </section>
  )
}
function Caption({ title, game, archived, children }) {
  return (
    <div className="data-title">
      <div>
        <small>
          {archived ? 'Archive' : 'Match centre'}
          {game ? '  /  Match ' + pad(game) : ''}
        </small>
        <h1>{title}</h1>
      </div>
      <div className={'actions' + (!game ? ' simple' : '')}>{children}</div>
    </div>
  )
}
export function AnalysisPage({ page, m, balls }) {
  const requested = Number(new URLSearchParams(location.search).get('game'))
  const past = Number.isSafeInteger(requested) && requested > 0 && requested !== m.game
  const prior = useResource(past ? path + '/games/' + requested : null)
  const saved = useMemo(() => read('recent', []).find((o) => o.game === requested), [requested])
  const props = { page, past }
  if (!past) return <Detail key={m.game} {...props} record={{ ...m, balls }} />
  if (prior.error && saved) return <Detail {...props} record={saved} />
  return (
    <>
      <a href="/history" className="back-games">
        <ArrowLeft size={16} /> Back to history
      </a>
      <Resource state={prior}>{(record) => <Detail {...props} record={record} />}</Resource>
    </>
  )
}
function Detail({ record: r, page, past }) {
  const [pick, setPick] = useState(null)
  const s = r.scoreboard,
    game = past ? r.game : null
  const n = pick || s.innings
  const data = useMemo(() => [1, 2].map((i) => inningsStats(r.balls, i)), [r.balls])
  const a = data[n - 1]
  const playerPage = page === 'players'
  return (
    <>
      <Caption
        title={playerPage ? 'Player comparison' : 'Match analytics'}
        game={r.game}
        archived={past}
      >
        {!playerPage && (
          <div className="switcher">
            {teams.map((t, i) => (
              <button
                key={t}
                aria-pressed={i === n - 1}
                onClick={() => setPick(i + 1)}
                disabled={i >= s.innings}
              >
                <Team i={i} />
                {short[i]}
              </button>
            ))}
          </div>
        )}
        <a className="secondary" href={gameLink(playerPage ? 'analytics' : 'players', game)}>
          {playerPage ? <ChartNoAxesCombined size={17} /> : <Users size={17} />}
          {playerPage ? 'Analytics' : 'Players'}
        </a>
        <a className="secondary" href={gameLink('ask', game)}>
          <Sparkles size={16} />
          Ask
        </a>
      </Caption>
      {past && (
        <div className="result-note">
          <Flag size={16} />
          {s.result || 'Partial scorecard · Match stopped early'}
          <span>
            MUM {(s.first || s).runs}/{(s.first || s).wickets} · DEL{' '}
            {s.first ? s.runs + '/' + s.wickets : '—'}
          </span>
        </div>
      )}
      {playerPage ? (
        <Comparisons s={s} balls={r.balls} />
      ) : (
        <>
          <section className="kpis" aria-label="Selected innings stats">
            {[
              [Bat, 'Score', a.runs + '/' + a.wickets, teams[n - 1]],
              [Gauge, 'Run rate', a.rate, overs(a.legal) + ' overs'],
              [Flame, 'Boundaries', a.boundaries, a.fours + ' fours · ' + a.sixes + ' sixes'],
              [CircleDot, 'Dot balls', a.dots, a.dotShare + '% of legal balls'],
            ].map(([Icon, label, value, note]) => (
              <div className="panel" key={label}>
                <small>
                  <Icon size={17} />
                  {label}
                </small>
                <b>{value}</b>
                <span>{note}</span>
              </div>
            ))}
          </section>
          <div className="data-layout">
            <div className="stack">
              <Momentum key={n} data={data} n={n} />
              <DeliveryGrid key={n + '-grid'} a={a} />
              <Charts s={n === 1 ? s.first || s : s} balls={r.balls} />
            </div>
            <div className="stack">
              <Breakdown a={a} />
              <Phases a={a} />
              <Wickets s={n === 1 ? s.first || s : s} />
              {!past && <Probability s={s} />}
              {past && <Scorecard s={s} />}
              <Summary rows={r.summaries || []} />
            </div>
          </div>
        </>
      )}
    </>
  )
}
function Momentum({ data, n }) {
  const [stat, setStat] = useState('Runs')
  const [choice, setChoice] = useState(null)
  const a = data[n - 1]
  const value = stat === 'Runs' ? 'total' : 'cumulativeRate'
  const max = Math.max(1, ...data.map((d) => d.overs.length))
  const high = Math.max(
    4,
    Math.ceil(
      Math.max(0, ...data.flatMap((d) => d.overs.map((o) => o[value]))) / 4 / (stat === 'Runs' ? 5 : 1),
    ) *
      4 *
      (stat === 'Runs' ? 5 : 1),
  )
  const x = (i) => 38 + (i / max) * 560,
    y = (v) => 202 - (174 * v) / high
  const active = choice === null ? Math.max(1, a.overs.length) : Math.min(max, choice)
  const item = a.overs[active - 1]
  const compare = data[2 - n].overs[active - 1]
  const loc = (e) => {
    const rect = e.currentTarget.getBoundingClientRect()
    setChoice(
      Math.min(
        max,
        Math.max(1, Math.round(((((e.clientX - rect.left) * 622) / rect.width - 38) / 560) * max)),
      ),
    )
  }
  return (
    <section className="panel momentum">
      <Heading
        icon={Activity}
        right={
          <div className="switcher narrow">
            {['Runs', 'Rate'].map((t) => (
              <button key={t} onClick={() => setStat(t)} aria-pressed={t === stat}>
                {t}
              </button>
            ))}
          </div>
        }
      >
        Scoring pace
      </Heading>
      {!a.balls ? (
        <p className="empty">Waiting for the opening delivery.</p>
      ) : (
        <>
          <div className="moment-sub">
            <span>Over {active}</span>
            {data.map((d, i) =>
              d.balls > 0 ? (
                <b key={i} style={{ color: colors[i] }}>
                  <i />
                  {short[i]} {d.overs[active - 1]?.[value] ?? '—'}
                </b>
              ) : null,
            )}
            <button className="text-action" onClick={() => setChoice(null)}>
              {choice === null ? 'Latest' : 'Go to latest'}
            </button>
          </div>
          <svg
            className="pace-chart"
            viewBox="0 0 622 240"
            role="img"
            aria-label="Cumulative innings by over. Circles mark wickets. Select an over with the slider."
            onPointerDown={loc}
            onPointerMove={(e) => {
              if (e.buttons) loc(e)
            }}
          >
            <defs>
              {colors.map((c, i) => (
                <linearGradient key={i} id={'fill' + i} x1="0" x2="0" y1="0" y2="1">
                  <stop offset="0%" stopColor={c} stopOpacity=".37" />
                  <stop offset="100%" stopColor={c} stopOpacity="0" />
                </linearGradient>
              ))}
            </defs>
            {[0, 1, 2, 3, 4].map((i) => (
              <g key={i}>
                <path
                  d={'M38 ' + y((high * i) / 4) + 'h560'}
                  stroke="var(--border)"
                  strokeDasharray="4 5"
                />
                <text x="29" y={y((high * i) / 4) + 5} textAnchor="end">
                  {(high * i) / 4}
                </text>
              </g>
            ))}
            {Array.from({ length: max + 1 }, (_, i) => i)
              .filter((i) => i === max || (i % Math.ceil(max / 7) === 0 && max - i > max / 13))
              .map((i) => (
                <text key={i} x={x(i)} y={231} textAnchor="middle">
                  {i}
                </text>
              ))}
            {data.map((d, i) => {
              const line =
                'M38 202 ' + d.overs.map((o) => 'L' + x(o.number) + ' ' + y(o[value])).join(' ')
              return d.balls > 0 ? (
                <g key={i} opacity={n === i + 1 ? 1 : 0.65}>
                  <path d={line + ' L' + x(d.overs.length) + ' 202Z'} fill={'url(#fill' + i + ')'} />
                  <path
                    d={line}
                    stroke={colors[i]}
                    strokeLinejoin="round"
                    fill="none"
                    strokeWidth="3.6"
                  />
                  {d.overs.map((o) =>
                    o.wickets > 0 ? (
                      <circle
                        key={o.number}
                        cx={x(o.number)}
                        cy={y(o[value])}
                        r="4.8"
                        stroke="var(--panel)"
                        strokeWidth="1.6"
                        fill="#fa5b74"
                      >
                        <title>{'Over ' + o.number + ' · ' + o.wickets + ' wickets'}</title>
                      </circle>
                    ) : null,
                  )}
                </g>
              ) : null
            })}
            <path d={'M' + x(active) + ' 14V202'} stroke="var(--muted)" strokeDasharray="4 4" />
            {item && (
              <circle
                cx={x(active)}
                cy={y(item[value])}
                r="6"
                stroke="var(--panel)"
                strokeWidth="2"
                fill={colors[n - 1]}
              />
            )}
          </svg>
          <input
            type="range"
            min="1"
            max={max}
            value={active}
            onChange={(e) => setChoice(+e.target.value)}
            aria-label="Inspect over"
            aria-valuetext={'Over ' + active}
            className="inspect"
          />
          <div className="pace-foot">
            <div>
              <b>
                {short[n - 1]} · Over {active}
              </b>
              <small>
                {item
                  ? item.runs +
                    (item.runs === 1 ? ' run · ' : ' runs · ') +
                    item.wickets +
                    (item.wickets === 1 ? ' wicket' : ' wickets') +
                    (item.legal < 6 ? ' · ' + item.legal + (item.legal === 1 ? ' ball' : ' balls') : '')
                  : 'Over not played'}
                {compare && item && item.legal === compare.legal
                  ? ' · ' +
                    (item.total === compare.total
                      ? 'Level'
                      : Math.abs(item.total - compare.total) +
                        (item.total > compare.total ? ' ahead' : ' behind'))
                  : ''}
              </small>
            </div>
            <span className="mini-legend">
              <i />
              Wicket
            </span>
          </div>
        </>
      )}
    </section>
  )
}
function Breakdown({ a }) {
  const group = [
    ['Boundary runs', a.boundaryRuns, 'var(--accent)'],
    ['Running', a.runs - a.boundaryRuns - a.extras, 'var(--blue)'],
    ['Extras', a.extras, 'var(--orange)'],
  ]
  let offset = 0
  return (
    <section className="panel mix">
      <Heading icon={Target}>Where runs came from</Heading>
      <div className="mix-body">
        <svg viewBox="0 0 148 148" role="img" aria-label={a.boundaryShare + '% of runs from boundaries'}>
          <circle cx="74" cy="74" r="61" stroke="var(--alt)" strokeWidth="16" fill="none" />
          {group.map(([label, v, c]) => {
            const length = (100 * v) / (a.runs || 1),
              start = offset
            offset += length
            return (
              <circle
                key={label}
                cx="74"
                cy="74"
                r="61"
                fill="none"
                transform="rotate(-90 74 74)"
                pathLength="100"
                stroke={c}
                strokeWidth="16"
                strokeDasharray={Math.max(length - 0.8, 0) + ' 100'}
                strokeDashoffset={-start}
              />
            )
          })}
          <text x="74" y="77" textAnchor="middle" fill="currentColor" fontSize="30" fontWeight="740">
            {a.boundaryShare}%
          </text>
          <text x="74" y="96" textAnchor="middle" fill="var(--muted)" fontSize="11">
            Boundaries
          </text>
        </svg>
        <div>
          {group.map(([label, v, c]) => (
            <div key={label}>
              <i style={{ background: c }} />
              {label}
              <b>{v}</b>
            </div>
          ))}
        </div>
      </div>
    </section>
  )
}
function Phases({ a }) {
  const high = Math.max(1, ...a.phases.map((p) => p.runs))
  return (
    <section className="panel phases">
      <Heading icon={Gauge}>Innings phases</Heading>
      {a.phases.map((p, i) => (
        <div className="phase" key={p.label}>
          <div>
            <b>{p.label}</b>
            <small>
              Ov {p.start}–{p.end}
            </small>
            <strong>{p.balls ? p.runs + '/' + p.wickets : '—'}</strong>
          </div>
          <div className="phase-fill">
            <i
              style={{ width: (p.runs * 100) / high + '%', background: [...colors, 'var(--accent)'][i] }}
            />
          </div>
          <small>
            {p.balls
              ? 'RR ' + p.rate + ' · ' + p.boundaries + ' boundaries · ' + p.dots + ' dots'
              : 'No deliveries'}
          </small>
        </div>
      ))}
    </section>
  )
}
function Wickets({ s }) {
  return (
    <section className="panel falls">
      <Heading icon={Flag}>Fall of wickets</Heading>
      {s.fall.length === 0 ? (
        <p className="empty">No wickets yet.</p>
      ) : (
        s.fall.map((w) => (
          <div key={w.wickets}>
            <Player name={w.name} />
            <b>{w.name}</b>
            <small>{w.overs} ov</small>
            <strong>
              {w.runs}/{w.wickets}
            </strong>
          </div>
        ))
      )}
    </section>
  )
}
function DeliveryGrid({ a }) {
  const [selected, setSelected] = useState(null)
  const o = a.overs.find((x) => x.number === selected) || a.overs.at(-1)
  return (
    <section className="panel gridmap">
      <Heading icon={Crosshair}>Over by over</Heading>
      <div className="matrix">
        {Array.from({ length: 20 }, (_, i) => {
          const row = a.overs[i]
          return (
            <button
              type="button"
              key={i}
              disabled={!row}
              aria-label={
                'Over ' +
                (i + 1) +
                (row ? ', ' + row.runs + ' runs, ' + row.wickets + ' wickets' : ', unplayed')
              }
              aria-pressed={o?.number === i + 1}
              className={!row ? '' : row.runs >= 11 ? 'hot' : row.runs > 5 ? 'warm' : 'cool'}
              onClick={() => setSelected(i + 1)}
            >
              <small>{pad(i + 1)}</small>
              <b>{row?.runs ?? '–'}</b>
              {row?.wickets > 0 && <i />}
            </button>
          )
        })}
      </div>
      <div className="map-key">
        <span>0–5</span>
        <span>6–10</span>
        <span>11+</span>
        <span>Wicket</span>
      </div>
      {o && (
        <div className="over-balls">
          <span>
            <b>Over {o.number}</b>
            <small>{o.rows[0].bowler}</small>
          </span>
          <div>
            {o.rows.map((b) => (
              <Chip b={b} key={b.seq} />
            ))}
          </div>
          <b>{o.runs} runs</b>
        </div>
      )}
    </section>
  )
}
function playerMetrics(balls, p, bat) {
  const rows = balls.filter((b) => (bat ? b.batter === p.name : b.bowler === p.name))
  const a = aggregate(rows)
  return bat
    ? [p.runs, p.balls, p.strikeRate.toFixed(1), p.fours, p.sixes, a.boundaryShare + '%', a.dots]
    : [p.wickets, p.runs, p.overs, p.economy.toFixed(2), p.maidens, a.dots, a.boundaries]
}
function Comparisons({ s, balls }) {
  const [bat, setBat] = useState(true)
  const list = leaders(s)
  const players = bat ? list.batters : list.bowlers
  const [names, setNames] = useState([])
  const left = players.find((x) => x.name === names[0]) || players[0]
  const right = players.find((x) => x.name === names[1] && x !== left) || players.find((x) => x !== left)
  const chosen = [left, right]
  const labels = bat
    ? ['Runs', 'Balls faced', 'Strike rate', 'Fours', 'Sixes', 'Boundary share', 'Dot balls']
    : ['Wickets', 'Runs conceded', 'Overs', 'Economy', 'Maidens', 'Dot balls', 'Boundaries']
  const options = (
    <div className="switcher narrow">
      {['Batting', 'Bowling'].map((v, i) => (
        <button
          key={v}
          aria-pressed={bat === !i}
          onClick={() => {
            setBat(!i)
            setNames([])
          }}
        >
          {v}
        </button>
      ))}
    </div>
  )
  const values = chosen.map((p) => p && playerMetrics(balls, p, bat))
  return (
    <section className="data-layout compare-page">
      <div className="panel versus-card">
        <Heading icon={Swords} right={options}>
          Head to head
        </Heading>
        {!right ? (
          <p className="empty">Comparison opens once two players have {bat ? 'batted' : 'bowled'}.</p>
        ) : (
          <>
            <div className="duo">
              {chosen.map((p, i) => (
                <div key={i} style={{ '--club': colors[i] }}>
                  <Player name={p.name} />
                  <small>
                    <Team i={p.side} />
                    {short[p.side]}
                  </small>
                  <select
                    value={p.name}
                    aria-label={'Player ' + (i + 1)}
                    onChange={(e) => {
                      const x = chosen.map((v) => v.name)
                      x[i] = e.target.value
                      setNames(x)
                    }}
                  >
                    {players.map((x) => (
                      <option key={x.name} disabled={x === chosen[1 - i]}>
                        {x.name}
                      </option>
                    ))}
                  </select>
                </div>
              ))}
              <em>VS</em>
            </div>
            <div className="duo-stats">
              {labels.map((label, i) => {
                const d = values.map((a) =>
                  label === 'Overs'
                    ? Number(a[i].split('.')[0]) * 6 + Number(a[i].split('.')[1])
                    : parseFloat(a[i]),
                )
                const total = d[0] + d[1]
                return (
                  <div key={label}>
                    <span>
                      <b>{values[0][i]}</b>
                      {label}
                      <b>{values[1][i]}</b>
                    </span>
                    <div>
                      {d.map((v, j) => (
                        <i key={j}>
                          <em
                            style={{
                              width: (total ? (100 * v) / Math.max(...d) : 0) + '%',
                              background: colors[j],
                            }}
                          />
                        </i>
                      ))}
                    </div>
                  </div>
                )
              })}
            </div>
          </>
        )}
      </div>
      <div className="panel leaders">
        <Heading icon={Trophy}>{bat ? 'Batting leaders' : 'Bowling leaders'}</Heading>
        <p className="muted">
          {bat ? 'Ranked by runs, then strike rate' : 'Ranked by wickets, then economy'}
        </p>
        {players.length === 0 && <p className="empty">Waiting for the first ball.</p>}
        {players.map((p, i) => {
          const idx = chosen.indexOf(p)
          const key = bat ? 'runs' : 'wickets'
          return (
            <button
              type="button"
              key={p.name}
              className="rank-row"
              onClick={() => setNames([p.name, (left === p ? right : left)?.name])}
              aria-label={'Compare ' + p.name}
              aria-pressed={idx >= 0}
            >
              <small>{pad(i + 1)}</small>
              <Player name={p.name} />
              <div>
                <b>{p.name}</b>
                <small>
                  {short[p.side]} · {bat ? p.balls + ' balls' : p.overs + ' ov'}
                </small>
                <div>
                  <i
                    style={{
                      width: (100 * p[key]) / (players[0][key] || 1) + '%',
                      background: idx >= 0 ? colors[idx] : 'var(--muted)',
                    }}
                  />
                </div>
              </div>
              <strong>
                {p[key]}
                {!bat && <small>W</small>}
              </strong>
            </button>
          )
        })}
      </div>
    </section>
  )
}
export function HistoryPage({ current }) {
  const [cursors, setCursors] = useState([])
  const before = cursors.at(-1)
  const state = useResource(path + '/games' + (before ? '?before=' + before : ''), current)
  const [filter, setFilter] = useState('All')
  const set = (c) => {
    setFilter('All')
    setCursors(c)
    window.scrollTo(0, 0)
  }
  return (
    <>
      <Caption title="Match history" archived>
        <a className="secondary" href="/ask">
          <Sparkles size={16} /> Ask the match
        </a>
      </Caption>
      <Resource state={state}>
        {(games) => {
          const { complete, wins, ties } = form(games)
          const shown = games.filter(
            (g) => filter === 'All' || (filter === 'Completed' ? g.completed : !g.completed),
          )
          return (
            <>
              {complete.length > 0 && (
                <div className="panel history-form">
                  <div className="form-count">
                    <Trophy size={23} />
                    <div>
                      <b>Head-to-head record</b>
                      <small>
                        {complete.length} completed on this page · {ties} tied
                      </small>
                    </div>
                  </div>
                  <div className="win-series">
                    <div>
                      <span>
                        <Team i={0} />
                        Mumbai <b>{wins[0]}</b>
                      </span>
                      <span>
                        <b>{wins[1]}</b> Delhi <Team i={1} />
                      </span>
                    </div>
                    <div className="series-bar">
                      {[wins[0], ties, wins[1]].map((value, i) => (
                        <i key={i} style={{ width: (value * 100) / complete.length + '%' }} />
                      ))}
                    </div>
                  </div>
                  <div className="series-trend" aria-label="Recent final scores">
                    {complete
                      .slice()
                      .reverse()
                      .map((g) => (
                        <a
                          key={g.game}
                          href={'/analytics?game=' + g.game}
                          title={'Match ' + g.game + ' · Mumbai ' + g.mumbai + ', Delhi ' + g.delhi}
                          aria-label={'Match ' + g.game + ' scores ' + g.mumbai + ' and ' + g.delhi}
                        >
                          {[g.mumbai, g.delhi].map((runs, i) => (
                            <i
                              key={i}
                              style={{
                                height:
                                  (100 * runs) /
                                    Math.max(1, ...complete.flatMap((x) => [x.mumbai, x.delhi])) +
                                  '%',
                                background: colors[i],
                              }}
                            />
                          ))}
                        </a>
                      ))}
                  </div>
                </div>
              )}
              <div className="history-controls">
                <div className="switcher narrow">
                  {['All', 'Completed', 'Partial'].map((t) => (
                    <button key={t} aria-pressed={t === filter} onClick={() => setFilter(t)}>
                      {t}
                    </button>
                  ))}
                </div>
                <small>{shown.length} matches</small>
              </div>
              {shown.length === 0 ? (
                <section className="panel empty">
                  {!games.length
                    ? 'No earlier matches yet. Completed games will appear here automatically.'
                    : 'No matches with this filter on this page.'}
                  <a className="text-action" href="/live">
                    Watch live <ArrowRight size={16} />
                  </a>
                </section>
              ) : (
                <div className="history-grid">
                  {shown.map((g) => (
                    <article key={g.game} className="panel history-card">
                      <div className="game-name">
                        <span>Match {pad(g.game)}</span>
                        <small>
                          {g.completed ? 'Final' : 'Partial'} ·{' '}
                          {new Date(g.endedAt).toLocaleString('en-IN', {
                            day: 'numeric',
                            month: 'short',
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </small>
                      </div>
                      {teams.map((t, i) => (
                        <div key={t} className="game-team">
                          <Team i={i} />
                          {t}
                          <b>
                            {i === 0
                              ? g.mumbai + '/' + g.mumWickets
                              : g.innings === 2
                                ? g.delhi + '/' + g.delWickets
                                : '—'}
                          </b>
                        </div>
                      ))}
                      <p>
                        {g.completed
                          ? g.mumbai === g.delhi
                            ? 'Match tied'
                            : g.mumbai > g.delhi
                              ? 'Mumbai won by ' + (g.mumbai - g.delhi) + ' runs'
                              : 'Delhi won by ' + (10 - g.delWickets) + ' wickets'
                          : 'Stopped early'}{' '}
                        · {g.boundaries} boundaries
                      </p>
                      <div className="game-links">
                        <a className="text-action" href={gameLink('analytics', g.game)}>
                          <ChartNoAxesCombined size={16} />
                          Analytics
                        </a>
                        <a href={gameLink('players', g.game)}>Players</a>
                        <a href={gameLink('ask', g.game)}>
                          <Sparkles size={15} />
                          Ask
                        </a>
                      </div>
                    </article>
                  ))}
                </div>
              )}
              <div className="page-controls">
                {before && (
                  <button className="secondary" onClick={() => set(cursors.slice(0, -1))}>
                    <ArrowLeft size={16} />
                    Newer
                  </button>
                )}
                {games.length === 12 && games.at(-1).game > 1 && (
                  <button className="secondary" onClick={() => set([...cursors, games.at(-1).game])}>
                    Older
                    <ArrowRight size={16} />
                  </button>
                )}
              </div>
            </>
          )
        }}
      </Resource>
    </>
  )
}
