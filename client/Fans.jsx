import React, { useEffect, useState, useRef } from 'react'
import {
  Trophy,
  Target,
  LockKeyhole,
  Timer,
  Check,
  History,
  MessageCircle,
  Send,
  Mic,
  Volume2,
  AudioLines,
  Sparkles,
  Languages,
  ArrowRight,
  Flame,
  FastForward,
} from 'lucide-react'
import { nextOver, buckets, template, overLabel } from '../shared/cricket'
import { Heading, Link, Chip, Resource, Modal } from './common'
import { cachedAnswer } from '../shared/offline'
import { Voice } from './Voice'
import { path, api, read, save, useResource } from './live'

export function Predict({ m, picks, user, login, notify, history = false, crowd }) {
  const s = m.scoreboard
  const next = nextOver(s)
  const votes = crowd?.rows.reduce((sum, v) => sum + v.votes, 0) || 0
  const old = picks.data?.find(
    (p) => next && p.game === m.game && p.innings === next.innings && p.over === next.over,
  )
  const [choice, setChoice] = useState(''),
    [busy, setBusy] = useState(false)
  const [now, setNow] = useState(Date.now())
  const left =
    !s.currentOver.length || s.currentOver.filter((b) => b.legal).length === 6
      ? 0
      : 6 - (s.legalBalls % 6)
  const end = m.resume_at || (s.lastSix.at(-1)?.ts || now) + (left + 1) * m.speed
  const seconds = Math.max(0, Math.ceil((end - now) / 1000))
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 500)
    return () => clearInterval(t)
  }, [])
  useEffect(() => setChoice(''), [m.game, next?.innings, next?.over])
  async function submit() {
    if (!choice) return notify('Choose a runs range first.')
    if (!user) return login()
    setBusy(true)
    try {
      const p = await api(path + '/predictions', { ...next, bucket: choice })
      picks.setData((a) => [p, ...(a || []).filter((x) => x.id !== p.id)])
      notify('Prediction locked for over ' + (p.over + 1))
    } catch (e) {
      notify(e.message)
      picks.retry()
    } finally {
      setBusy(false)
    }
  }
  return (
    <>
      <section className="panel predict">
        <Heading
          icon={Target}
          right={
            next && (
              <span className="timer">
                <Timer size={15} />
                {m.status === 'paused'
                  ? 'Paused'
                  : seconds >= 60
                    ? '1m+'
                    : '00:' + String(seconds).padStart(2, '0')}
              </span>
            )
          }
        >
          Predict the next over
        </Heading>
        {next ? (
          <>
            <p>
              How many runs in <strong>over {next.over + 1}</strong>
              {next.innings !== s.innings ? ' of the chase' : ''}?
            </p>
            <div className="choices">
              {buckets.map((x) => (
                <button
                  key={x}
                  disabled={!!old || busy}
                  aria-pressed={(old?.bucket || choice) === x}
                  onClick={() => setChoice(x)}
                >
                  {x.replace('-', '–')}
                  <small>runs</small>
                </button>
              ))}
            </div>
            <button className="primary w-full" disabled={!!old || busy} onClick={submit}>
              {old ? (
                <>
                  <Check size={18} />
                  Prediction locked
                </>
              ) : busy ? (
                'Locking…'
              ) : (
                <>
                  Lock prediction
                  <LockKeyhole size={16} />
                </>
              )}
            </button>
          </>
        ) : (
          <p className="empty">Predictions reopen with the next game.</p>
        )}
        {votes > 0 && (
          <div className="crowd">
            <small>
              Fan predictions · {votes} {votes === 1 ? 'vote' : 'votes'}
            </small>
            {buckets.map((x) => {
              const count = crowd.rows.find((r) => r.bucket === x)?.votes || 0
              const pct = Math.round((100 * count) / votes)
              return (
                <div key={x}>
                  <span>{x}</span>
                  <i>
                    <b style={{ width: pct + '%' }} />
                  </i>
                  <span>{pct}%</span>
                </div>
              )
            })}
          </div>
        )}
        {history && (
          <p className="note">
            Earn 10 points for an exact pick or 3 for an adjacent range. The timer is an estimate.
            Picks close on the first delivery.
          </p>
        )}
      </section>
      {history && (
        <section className="panel">
          <Heading icon={History}>Your predictions</Heading>
          {!user ? (
            <div className="empty">
              <button className="secondary" onClick={login}>
                Log in to see your picks
              </button>
            </div>
          ) : (
            <Resource state={picks}>
              {(data) =>
                data.length ? (
                  <div className="picks">
                    {data.map((p) => (
                      <div key={p.id}>
                        <div>
                          <b>Over {p.over + 1}</b>
                          <small>
                            Match {p.game} · Innings {p.innings}
                          </small>
                        </div>
                        <div>
                          {p.bucket} runs
                          <small>
                            {p.scored
                              ? 'Actual · ' + p.runs
                              : p.game !== m.game || p.innings < s.innings
                                ? 'Voided'
                                : 'Pending'}
                          </small>
                        </div>
                        <b>{p.scored ? '+' + p.points + ' pts' : '—'}</b>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="empty">Make your first prediction above.</div>
                )
              }
            </Resource>
          )}
        </section>
      )}
    </>
  )
}

export function Board({ state, user, mini }) {
  return (
    <section className="panel">
      <Heading icon={Trophy} right={mini && <Link to="board">View all</Link>}>
        Leaderboard
      </Heading>
      <Resource state={state}>
        {(rows) =>
          rows.length ? (
            <div className="leaders">
              {rows
                .filter((r, i) => !mini || i < 5 || r.userId === user?.id)
                .map((r) => (
                  <div key={r.userId} className={user?.id === r.userId ? 'me' : ''}>
                    <b className="rank">{r.rank}</b>
                    <div className="flex-1 min-w-0">
                      <div className="truncate font-semibold">
                        {r.name}
                        {r.userId === user?.id ? ' (you)' : ''}
                      </div>
                      <small>
                        {r.correct}/{r.total} correct
                        {r.streak >= 3 ? ' · ' + r.streak + ' in a row' : ''}
                        {r.streak >= 5 ? ' · Oracle' : ''}
                      </small>
                    </div>
                    {r.streak >= 3 && <Flame size={18} color="var(--orange)" />}
                    <strong>{r.points} pts</strong>
                  </div>
                ))}
            </div>
          ) : (
            <div className="empty">
              <Trophy size={32} />
              The first scored over will set the rankings.
              <Link to="predict">Make a prediction</Link>
            </div>
          )
        }
      </Resource>
    </section>
  )
}
export function Digest({ balls, count, close }) {
  const list = balls.slice(-Math.max(1, count || 12))
  const runs = list.reduce((n, b) => n + b.total_runs, 0),
    w = list.filter((b) => b.wicket)
  const top = Object.entries(
    list.reduce((a, b) => ({ ...a, [b.batter]: (a[b.batter] || 0) + b.runs_bat }), {}),
  ).sort((a, b) => b[1] - a[1])[0]
  return (
    <Modal title="Catch me up" close={close}>
      {!list.length ? (
        <p className="empty">Waiting for play to begin.</p>
      ) : (
        <ul className="lines">
          <li>
            {runs} runs and {w.length} wickets from the last {list.length} deliveries.
          </li>
          <li>
            {top[0]} added {top[1]} runs in this spell.
          </li>
          <li>
            {w.length
              ? 'Last out was ' + w.at(-1).dismissed + ' at ' + overLabel(w.at(-1)) + '.'
              : list.filter((b) => b.runs_bat >= 4).length +
                ' boundaries, with all wickets intact in this spell.'}
          </li>
        </ul>
      )}
    </Modal>
  )
}
export function Feed({ balls, mini, catchUp, rail }) {
  const [hi, setHi] = useState(read('hi', false)),
    [filter, setFilter] = useState('All balls')
  const rows = balls
    .filter(
      (b) =>
        filter === 'All balls' ||
        (filter === 'Wickets' && b.wicket) ||
        (filter === 'Boundaries' && b.runs_bat >= 4),
    )
    .reverse()
  return (
    <section className="panel feed">
      <Heading
        icon={AudioLines}
        right={
          <button className="text-action" onClick={catchUp}>
            <FastForward size={16} /> Catch me up
          </button>
        }
      >
        Ball by ball
      </Heading>
      {!mini && rail}
      {!mini && (
        <div className="toolbar pt-3">
          <select
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            aria-label="Filter feed"
          >
            {['All balls', 'Wickets', 'Boundaries'].map((v) => (
              <option key={v}>{v}</option>
            ))}
          </select>
          <button
            className="secondary"
            onClick={() => {
              save('hi', !hi)
              setHi(!hi)
            }}
          >
            <Languages size={17} />
            {hi ? 'Hinglish' : 'English'}
          </button>
        </div>
      )}
      <div aria-live="polite" aria-relevant="additions text">
        {!rows.length ? (
          <div className="empty">No deliveries to show yet.</div>
        ) : (
          rows.slice(0, mini ? 5 : 600).map((b, i) => (
            <React.Fragment key={b.seq}>
              {i > 0 && rows[i - 1].innings !== b.innings && (
                <p className="divider">First innings</p>
              )}
              <div className="delivery">
                <span className="over-num">{overLabel(b)}</span>
                <Chip b={b} />
                <div>
                  <strong>
                    {b.bowler} to {b.batter}
                  </strong>
                  {hi ? (
                    <p>{template(b, true)}</p>
                  ) : (
                    <p>
                      {!!b.generated && (
                        <span className="model-badge">
                          <Sparkles size={12} />
                          Gemini
                        </span>
                      )}
                      {b.commentary || template(b)}
                    </p>
                  )}
                </div>
              </div>
            </React.Fragment>
          ))
        )}
      </div>
      {mini && (
        <div className="center-link">
          <Link to="feed">See all deliveries</Link>
        </div>
      )}
    </section>
  )
}
export function Chat({ state, user, login, notify, compact }) {
  const [draft, setDraft] = useState(''),
    [busy, setBusy] = useState(false)
  const list = useRef()
  useEffect(() => {
    if (list.current) list.current.scrollTop = list.current.scrollHeight
  }, [state.data?.at(-1)?.id])
  async function submit(e) {
    e.preventDefault()
    if (!user) return login()
    if (!draft.trim() || busy) return
    setBusy(true)
    try {
      const msg = await api(path + '/chat', { text: draft })
      state.setData((a) => (a?.some((m) => m.id === msg.id) ? a : [...(a || []), msg].slice(-100)))
      setDraft((current) => (current === draft ? '' : current))
    } catch (err) {
      notify(err.message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <section className={'panel chat ' + (compact ? 'compact' : '')}>
      <Heading icon={MessageCircle} right={compact && <Link to="chat">Open chat</Link>}>
        Fan chat
      </Heading>
      <Resource state={state}>
        {(messages) => (
          <div className="messages" ref={list}>
            {messages.length ? (
              messages.slice(compact ? -5 : -100).map((m) => (
                <div className="message" key={m.id}>
                  <span className="avatar">{m.name.slice(0, 1).toUpperCase()}</span>
                  <div>
                    <b>{m.name}</b>
                    <time>
                      {new Date(m.ts).toLocaleTimeString([], {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </time>
                    <p>{m.text}</p>
                  </div>
                </div>
              ))
            ) : (
              <div className="empty">
                <MessageCircle size={32} />
                Start the conversation.
              </div>
            )}
          </div>
        )}
      </Resource>
      {user ? (
        <form onSubmit={submit} className="composer">
          <input
            aria-label="Chat message"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder="Say something…"
            maxLength={400}
          />
          <button
            className="primary"
            disabled={busy || !draft.trim()}
            aria-label={busy ? 'Sending' : 'Send'}
          >
            {busy ? '…' : <Send size={18} />}
          </button>
        </form>
      ) : (
        <div className="composer">
          <button className="secondary w-full" onClick={login}>
            Log in to chat
          </button>
        </div>
      )}
      {user && (
        <p className="model-note">
          Chat is moderated. When enabled, Gemini checks messages for abuse. Keep personal details
          private.
        </p>
      )}
    </section>
  )
}
const suggestions = [
  'Who is the top scorer?',
  'What’s the run rate?',
  'How many sixes so far?',
  'Who took the most wickets?',
  'What was the powerplay score?',
  'What’s the partnership?',
]
export function Ask({ notify, match, balls, status }) {
  const recent = useResource(path + '/recent', match.game + '-' + status)
  const [archive, setArchive] = useState(() => read('recent', []))
  useEffect(() => {
    if (recent.data) {
      setArchive(recent.data)
      save('recent', recent.data)
    }
  }, [recent.data])
  const initial = Number(new URLSearchParams(location.search).get('game'))
  const [game, setGame] = useState(initial > 0 && Number.isSafeInteger(initial) ? initial : 0)
  const [autoRead, setAutoRead] = useState(read('autoRead', false))
  const [question, setQuestion] = useState(''),
    [log, setLog] = useState([]),
    [busy, setBusy] = useState(false),
    [lang, setLang] = useState(read('voice-language', 'en-IN')),
    [listening, setListening] = useState(false)
  const recog = useRef()
  useEffect(
    () => () => {
      recog.current?.abort()
      window.speechSynthesis?.cancel()
    },
    [],
  )
  async function ask(q) {
    if (busy || !q.trim()) return
    setBusy(true)
    setQuestion('')
    try {
      const offline = status === 'offline' || status === 'error'
      const info = offline
        ? { answer: cachedAnswer(match, balls, q, lang, game || undefined, archive) }
        : await api(path + '/ask', { question: q, lang, game: game || undefined })
      const { answer, generated } = info
      if (autoRead) speak(answer)
      setLog((a) => [{ question: q, answer, offline, generated }, ...a.slice(0, 14)])
    } catch (e) {
      setQuestion(q)
      notify(e.message)
    } finally {
      setBusy(false)
    }
  }
  function voice() {
    const Speech = window.SpeechRecognition || window.webkitSpeechRecognition
    if (!Speech) return notify('Browser dictation is unavailable. Try recording below or type.')
    if (listening) {
      recog.current?.stop()
      return
    }
    const r = (recog.current = new Speech())
    r.lang = lang
    r.onresult = (e) => setQuestion(e.results[0][0].transcript)
    r.onerror = (e) =>
      notify(
        e.error === 'no-speech'
          ? 'No speech detected. Try again or record a question below.'
          : 'Dictation unavailable. Try recording below or type.',
      )
    r.onend = () => setListening(false)
    try {
      r.start()
      setListening(true)
    } catch {
      setListening(false)
      notify('Speech input is unavailable.')
    }
  }
  function speak(text) {
    if (!window.speechSynthesis) return notify('This browser does not support reading aloud.')
    const u = new SpeechSynthesisUtterance(text)
    u.lang = lang
    speechSynthesis.cancel()
    speechSynthesis.speak(u)
  }
  return (
    <section className="panel ask">
      <Heading
        icon={Sparkles}
        right={
          <select
            value={lang}
            onChange={(e) => {
              setLang(e.target.value)
              save('voice-language', e.target.value)
            }}
            aria-label="Voice language"
          >
            <option value="en-IN">English</option>
            <option value="hi-IN">हिन्दी</option>
          </select>
        }
      >
        Ask the match
      </Heading>
      <div className="scope-pick">
        <label htmlFor="match-choice">
          <History size={17} />
          Search in
        </label>
        <select id="match-choice" value={game} onChange={(e) => setGame(Number(e.target.value))}>
          <option value={0}>Live · Match {match.game}</option>
          {archive
            .filter((x) => x.forGame === match.game)
            .map((x) => (
              <option key={x.game} value={x.game}>
                Match {x.game} · {x.relative === 1 ? 'Previous' : 'Two matches ago'}
              </option>
            ))}
          {!!game && !archive.some((x) => x.game === game && x.forGame === match.game) && (
            <option value={game}>Match {game}</option>
          )}
        </select>
        <a href="/history">
          All matches <ArrowRight size={14} />
        </a>
      </div>
      <p className="muted">
        Ask about a player, an over or an earlier match. Gemini may process your question. Keep
        personal details private.
      </p>
      <form
        className="composer"
        onSubmit={(e) => {
          e.preventDefault()
          ask(question)
        }}
      >
        <input
          aria-label="Match question"
          placeholder={listening ? 'Listening…' : 'Ask a match question…'}
          value={question}
          maxLength="240"
          onChange={(e) => setQuestion(e.target.value)}
        />
        <button
          type="button"
          aria-label="Voice input"
          className={'icon ' + (listening ? 'active' : '')}
          onClick={voice}
        >
          <Mic size={19} />
        </button>
        <button aria-label="Ask" className="primary" disabled={busy || !question.trim()}>
          <ArrowRight size={19} />
        </button>
      </form>
      {status !== 'offline' && <Voice fill={setQuestion} disabled={busy || listening} />}
      <label className="read-option">
        <input
          type="checkbox"
          checked={autoRead}
          onChange={(e) => {
            setAutoRead(e.target.checked)
            save('autoRead', e.target.checked)
          }}
        />{' '}
        Read answers aloud
      </label>
      <div className="suggestions">
        {(lang === 'hi-IN'
          ? [
              'स्कोर क्या है?',
              'सबसे ज्यादा रन किसने बनाए?',
              'कितने छक्के लगे?',
              'रन रेट क्या है?',
              'पावरप्ले का स्कोर?',
              'साझेदारी कितनी है?',
            ]
          : [
              ...(game
                ? []
                : [
                    'Who scored the most runs in the previous match?',
                    'Top scorer two matches ago?',
                  ]),
              ...suggestions,
              ...(match.id !== 'demo' ? ['What is the venue?', 'Who is playing?'] : []),
            ]
        ).map((x) => (
          <button key={x} className="secondary" onClick={() => ask(x)} disabled={busy}>
            {x}
          </button>
        ))}
      </div>
      <div aria-live="polite">
        {busy && <div className="skeleton my-4" />}
        {log.map((l, i) => (
          <div className="answer" key={i}>
            <b>{l.question}</b>
            {l.offline && <small>From the last saved scorecard</small>}
            <p>
              {l.answer}
              <button className="icon" onClick={() => speak(l.answer)} aria-label="Read answer">
                <Volume2 size={19} />
              </button>
            </p>
            {l.generated && (
              <span className="model-badge">
                <Sparkles size={12} />
                Gemini · verified against the scorecard
              </span>
            )}
            {/^Match \d+ ·/.test(l.answer) && (
              <a className="archive-ref" href={'/analytics?game=' + l.answer.split(' ')[1]}>
                View match stats <ArrowRight size={14} />
              </a>
            )}
          </div>
        ))}
      </div>
    </section>
  )
}
