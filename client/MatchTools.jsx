import React, { useEffect, useMemo, useState, useRef } from 'react'
import {
  Bookmark,
  Headphones,
  History,
  Swords,
  ChevronLeft,
  ChevronRight,
  Play,
  Pause,
  SkipBack,
  Volume2,
  BookmarkCheck,
  WifiOff,
  Radio,
  ChartColumn,
} from 'lucide-react'
import { FixtureContext } from './common'
import { matchInfo } from '../shared/fixtures'
import { template, overLabel } from '../shared/cricket'
import { makeFrames, duel, callout } from '../shared/insights'
import { Chip, Player, Modal, Team, Resource } from './common'
import { useResource, path, read, save } from './live'

export function ToolRail({ open, audio }) {
  return (
    <div className="toolrail">
      <button onClick={() => open('replay')}>
        <History />
        Replay
      </button>
      <button onClick={() => open('duel')}>
        <Swords />
        Matchups
      </button>
      <button onClick={() => open('audio')} className={audio ? 'active' : ''}>
        <Headphones />
        {audio ? 'On air' : 'Listen'}
      </button>
    </div>
  )
}
function narrate(text, lang) {
  if (!window.speechSynthesis || !window.SpeechSynthesisUtterance) return false
  try {
    const u = new SpeechSynthesisUtterance(text)
    u.lang = lang
    u.rate = 1.08
    speechSynthesis.cancel()
    speechSynthesis.speak(u)
    return true
  } catch {
    return false
  }
}
export function useAudio(balls, status) {
  const [mode, setMode] = useState('')
  const [lang, setLang] = useState(read('radio-lang', 'en-IN'))
  const last = useRef(0)
  const seq = balls.at(-1)?.seq
  useEffect(() => {
    if (!seq || last.current === seq) return
    last.current = seq
    if (!mode || status !== 'live') return
    const b = makeFrames(balls).at(-1)
    const text = callout(b, mode, lang)
    if (text) narrate(text, lang)
  }, [seq, status, mode, lang])
  useEffect(() => () => window.speechSynthesis?.cancel(), [])
  function start(newMode, language) {
    if (!newMode) {
      window.speechSynthesis?.cancel()
      setMode('')
      return true
    }
    const ok = narrate(language === 'hi-IN' ? 'लाइव कमेंट्री चालू है।' : 'Live audio is on.', language)
    if (ok) {
      setMode(newMode)
      setLang(language)
      save('radio-lang', language)
    }
    return ok
  }
  return { mode, lang, start }
}
export function AudioOptions({ audio, close }) {
  const [lang, setLang] = useState(audio.lang),
    [error, setError] = useState('')
  function select(mode) {
    if (!audio.start(mode, lang))
      return setError(
        'Speech playback is unavailable in this browser. The text feed is still live.',
      )
    close()
  }
  return (
    <Modal title="Listen live" close={close}>
      <div className="toolbody">
        <p className="muted">
          Hear the action while this tab is open. Choose when to hear an update.
        </p>
        <div className="segments my-3">
          {['en-IN', 'hi-IN'].map((x) => (
            <button key={x} aria-pressed={lang === x} onClick={() => setLang(x)}>
              {x === 'en-IN' ? 'English' : 'हिन्दी'}
            </button>
          ))}
        </div>
        {[
          ['highlights', 'Wickets and boundaries', Radio],
          ['overs', 'Score at the end of each over', ChartColumn],
          ['all', 'Every delivery', Volume2],
        ].map(([mode, label, Icon]) => (
          <button
            key={mode}
            aria-pressed={mode === audio.mode}
            className="audio-option"
            onClick={() => select(mode)}
          >
            <Icon size={19} />
            {label}
            <ChevronRight size={16} />
          </button>
        ))}
        {audio.mode && (
          <button className="secondary w-full mt-4" onClick={() => select('')}>
            Stop audio
          </button>
        )}
        {error && (
          <p className="muted mt-3" role="alert">
            {error}
          </p>
        )}
      </div>
    </Modal>
  )
}
function Ticker({ rows, idx, pick }) {
  const max = Math.max(6, ...rows.map((b) => b.runs))
  const pos = (i) => 8 + (i * 544) / Math.max(1, rows.length - 1)
  const y = (b) => 92 - (80 * b.runs) / max
  return (
    <svg
      viewBox="0 0 560 106"
      className="ticker"
      role="img"
      aria-label="Cumulative runs and wickets. Use the slider to select a ball."
      onClick={(e) => {
        const rect = e.currentTarget.getBoundingClientRect()
        const fraction = (((e.clientX - rect.left) * 560) / rect.width - 8) / 544
        pick(Math.round(fraction * (rows.length - 1)))
      }}
    >
      {[12, 52, 92].map((y) => (
        <path key={y} d={'M8 ' + y + 'h544'} stroke="var(--border)" strokeDasharray="4 4" />
      ))}
      {[1, 2].map((n) => (
        <polyline
          key={n}
          points={rows.map((b, i) => (b.innings === n ? pos(i) + ',' + y(b) : '')).join(' ')}
          fill="none"
          strokeWidth="2.6"
          strokeLinejoin="round"
          stroke={n === 1 ? 'var(--blue)' : 'var(--orange)'}
        />
      ))}
      {rows.map((b, i) =>
        b.wicket ? (
          <circle key={b.seq} cx={pos(i)} cy={y(b)} r="4.3" fill="#fa526d" stroke="var(--panel)" />
        ) : null,
      )}
      <path stroke="var(--accent)" d={'M' + pos(idx) + ' 4v94'} />
      <circle cx={pos(idx)} cy={y(rows[idx])} r="5" fill="var(--accent)" stroke="var(--panel)" />
    </svg>
  )
}
function Playback({ frames, initial, bookmarks, update }) {
  const [filter, setFilter] = useState('All balls')
  const [index, setIndex] = useState(() =>
    initial
      ? Math.max(
          0,
          frames.findIndex((b) => b.seq === initial),
        )
      : frames.length - 1,
  )
  const seek = useRef(null)
  useEffect(() => {
    if (initial) seek.current?.focus()
  }, [initial])
  const [play, setPlay] = useState(false),
    [rate, setRate] = useState(1)
  const rows = frames.filter(
    (x) =>
      filter === 'All balls' ||
      (filter === 'Wickets' && x.wicket) ||
      (filter === 'Boundaries' && x.runs_bat >= 4) ||
      (filter === 'Saved' && bookmarks.some((b) => b.seq === x.seq)),
  )
  const i = Math.max(0, Math.min(index, rows.length - 1)),
    b = rows[i]
  const marked = b && bookmarks.some((x) => x.seq === b.seq)
  function pick(n) {
    setPlay(false)
    setIndex(Math.max(0, Math.min(n, rows.length - 1)))
  }
  useEffect(() => {
    if (!play) return
    if (i >= rows.length - 1) {
      setPlay(false)
      return
    }
    const t = setTimeout(() => setIndex(i + 1), 1600 / rate)
    return () => clearTimeout(t)
  }, [i, play, rate, rows.length])
  return (
    <>
      <div className="segments replay-filters">
        {['All balls', 'Wickets', 'Boundaries', 'Saved'].map((v) => (
          <button
            aria-pressed={filter === v}
            onClick={() => {
              setFilter(v)
              pick(0)
            }}
            key={v}
          >
            {v}
          </button>
        ))}
      </div>
      {!b ? (
        <p className="empty">
          {filter === 'Saved'
            ? 'Use the bookmark on a delivery to save it here.'
            : 'No matching deliveries yet.'}
        </p>
      ) : (
        <>
          <div className="replay-stage">
            <div className="stage-line">
              <Team i={b.innings - 1} />
              <b>{b.team}</b>
              <strong>
                {b.score} <small>({b.overs})</small>
              </strong>
            </div>
            <div className="replay-copy">
              <Chip b={b} />
              <div>
                <strong>
                  {b.bowler} to {b.batter}
                </strong>
                <p>{read('hi') ? template(b, true) : b.commentary || template(b)}</p>
              </div>
              <button
                className="icon"
                aria-label={marked ? 'Remove bookmark' : 'Save delivery'}
                aria-pressed={marked}
                onClick={() =>
                  update(
                    marked
                      ? bookmarks.filter((x) => x.seq !== b.seq)
                      : [b, ...bookmarks].slice(0, 100),
                  )
                }
              >
                {marked ? <BookmarkCheck size={20} /> : <Bookmark size={20} />}
              </button>
            </div>
          </div>
          <Ticker rows={rows} idx={i} pick={pick} />
          <input
            className="seek"
            type="range"
            min={0}
            max={rows.length - 1}
            value={i}
            onChange={(e) => pick(Number(e.target.value))}
            ref={seek}
            aria-label="Replay position"
            aria-valuetext={'Innings ' + b.innings + ' · ' + overLabel(b) + ' · ' + b.score}
          />
          <div className="stage-caption">
            <span>
              Innings {b.innings} · Over {overLabel(b)}
            </span>
            <span>
              {i + 1} of {rows.length}
            </span>
          </div>
          <div className="replay-controls">
            <button className="icon" onClick={() => pick(0)} aria-label="Beginning">
              <SkipBack size={17} />
            </button>
            <button
              className="icon"
              disabled={!i}
              onClick={() => pick(i - 1)}
              aria-label="Previous delivery"
            >
              <ChevronLeft />
            </button>
            <button
              className="primary play"
              aria-label={play ? 'Pause replay' : 'Play replay'}
              onClick={() => {
                if (i === rows.length - 1) setIndex(0)
                setPlay(!play)
              }}
            >
              {play ? <Pause size={19} /> : <Play size={19} fill="currentColor" />}
            </button>
            <button
              className="icon"
              disabled={i === rows.length - 1}
              onClick={() => pick(i + 1)}
              aria-label="Next delivery"
            >
              <ChevronRight />
            </button>
            <button
              className="secondary"
              aria-label={'Playback speed ' + rate + ' times'}
              onClick={() => setRate(rate === 4 ? 1 : rate * 2)}
            >
              {rate}×
            </button>
          </div>
        </>
      )}
    </>
  )
}
export function Replay({ m, balls, close }) {
  const [current] = useState(() => ({
    fixture: matchInfo(m),
    game: m.game,
    balls,
    summaries: m.summaries,
  }))
  const [id, setId] = useState(current.game)
  const archive = useResource(path + '/games')
  const previous = useResource(id === current.game ? null : path + '/games/' + id)
  const [saved, setSaved] = useState(read('bookmarks', []))
  const [initial, setInitial] = useState(null)
  const [jump, setJump] = useState(0)
  const record = id === current.game ? current : previous.data?.game === id ? previous.data : null
  const frames = useMemo(() => makeFrames(record?.balls || [], record?.fixture), [record])
  const change = (id) => {
    setId(id)
    setInitial(null)
  }
  const update = (a) => {
    save('bookmarks', a)
    setSaved(a)
  }
  return (
    <Modal wide title="Match replay" close={close}>
      <div className="toolbody">
        <div className="replay-top">
          <select
            value={id}
            aria-label="Replay match"
            onChange={(e) => change(Number(e.target.value))}
          >
            <option value={current.game}>Match {current.game} · Current</option>
            {id !== current.game && !archive.data?.some((g) => g.game === id) && (
              <option value={id}>Match {id} · Saved</option>
            )}
            {archive.data
              ?.filter((x) => x.game !== current.game)
              .map((x) => (
                <option key={x.game} value={x.game}>
                  Match {x.game} ·{' '}
                  {matchInfo(x)
                    .sides.map((t) => t.code)
                    .join(' v ')}
                </option>
              ))}
          </select>
          <button className="text-action" onClick={close}>
            <Radio size={16} />
            Back to live
          </button>
        </div>
        {archive.error && (
          <button className="text-action" onClick={archive.retry}>
            <WifiOff size={15} />
            Retry loading previous games
          </button>
        )}
        {record ? (
          <FixtureContext.Provider value={matchInfo(record)}>
            <Playback
              key={id + '-' + jump}
              frames={frames}
              initial={initial}
              bookmarks={saved}
              update={update}
            />
          </FixtureContext.Provider>
        ) : (
          <Resource state={{ ...previous, data: null }}>{() => null}</Resource>
        )}
        {record?.summaries?.map((r) => (
          <details className="recap" key={r.innings}>
            <summary>Innings {r.innings} highlights</summary>
            <ul className="lines">
              {r.highlights.map((h) => (
                <li key={h}>{h}</li>
              ))}
            </ul>
          </details>
        ))}
        {saved.length > 0 && (
          <details className="recap">
            <summary>My saved moments ({saved.length})</summary>
            {saved.map((b) => (
              <div className="saved-row" key={b.seq}>
                <Chip b={b} />
                <button
                  className="text-left"
                  aria-label={'Replay saved ball ' + b.seq}
                  onClick={() => {
                    setInitial(b.seq)
                    setId(b.game)
                    setJump((v) => v + 1)
                  }}
                >
                  <small>
                    Match {b.game} · {b.team} · {b.overs} overs · {b.score}
                  </small>
                  <p>{b.commentary || template(b)}</p>
                </button>
                <button
                  className="icon"
                  aria-label={'Remove saved ball ' + b.seq}
                  onClick={() => update(saved.filter((x) => x.seq !== b.seq))}
                >
                  <BookmarkCheck size={18} />
                </button>
              </div>
            ))}
          </details>
        )}
        <small className="replay-tip">
          Replay pauses the view at the moment you open it. The live feed continues in the
          background.
        </small>
      </div>
    </Modal>
  )
}
const unique = (arr) => [...new Set(arr)]
export function Matchups({ balls, close }) {
  const [bat, setBat] = useState(balls.at(-1)?.batter)
  const [bowl, setBowl] = useState(balls.at(-1)?.bowler)
  const bats = unique(balls.map((b) => b.batter))
  const batter = bats.includes(bat) ? bat : bats.at(-1)
  const arms = unique(balls.filter((b) => b.batter === batter).map((b) => b.bowler))
  const bowler = arms.includes(bowl) ? bowl : arms.at(-1)
  const d = duel(balls, batter, bowler)
  const [teamsheet, setSheet] = useState('Duels')
  const ranking = unique(balls.map((b) => b.bowler))
    .map((name) => {
      const x = duel(balls, batter, name)
      return x
    })
    .filter((x) => x.rows.length)
    .sort((a, b) => b.runs - a.runs)
  return (
    <Modal title="Player matchups" close={close} wide>
      {!balls.length ? (
        <div className="empty">Waiting for the first delivery.</div>
      ) : (
        <div className="toolbody">
          <div className="contestants">
            <label>
              <Player name={batter} />
              <small>Batter</small>
              <select
                aria-label="Choose batter"
                value={batter}
                onChange={(e) => setBat(e.target.value)}
              >
                {bats.map((x) => (
                  <option key={x}>{x}</option>
                ))}
              </select>
            </label>
            <b>VS</b>
            <label>
              <Player name={bowler} />
              <small>Bowler</small>
              <select
                aria-label="Choose bowler"
                value={bowler}
                onChange={(e) => setBowl(e.target.value)}
              >
                {arms.map((x) => (
                  <option key={x}>{x}</option>
                ))}
              </select>
            </label>
          </div>
          <div className="duel-stats">
            {[
              ['Runs', d.runs],
              ['Balls', d.faced],
              ['Strike rate', d.strikeRate],
              ['Dots', d.dots],
              ['4s / 6s', d.fours + ' / ' + d.sixes],
              ['Out', d.wickets],
            ].map(([label, value]) => (
              <div key={label}>
                <strong>{value}</strong>
                <small>{label}</small>
              </div>
            ))}
          </div>
          <div className="segments mt-4">
            {['Duels', 'All bowlers'].map((x) => (
              <button key={x} aria-pressed={teamsheet === x} onClick={() => setSheet(x)}>
                {x}
              </button>
            ))}
          </div>
          {teamsheet === 'Duels' ? (
            <>
              <div className="flex flex-wrap gap-2">
                {d.rows.map((b) => (
                  <span key={b.seq} title={overLabel(b) + ' · ' + template(b)}>
                    <Chip b={b} />
                  </span>
                ))}
              </div>
              <small className="mt-4">
                Oldest first. Runs off the bat only. Wides do not count as balls faced.
              </small>
            </>
          ) : (
            ranking.map((x) => (
              <button
                key={x.bowler}
                className="duel-row"
                onClick={() => {
                  setBowl(x.bowler)
                  setSheet('Duels')
                }}
              >
                <span>{x.bowler}</span>
                <i>
                  <b style={{ width: (x.runs / Math.max(1, ranking[0].runs)) * 100 + '%' }} />
                </i>
                <strong>
                  {x.runs} ({x.faced})
                </strong>
              </button>
            ))
          )}
        </div>
      )}
    </Modal>
  )
}
