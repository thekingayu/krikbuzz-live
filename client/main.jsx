import React, { useState, useEffect, useRef } from 'react'
import { createRoot } from 'react-dom/client'
import {
  Radio,
  List,
  Target,
  MessageCircle,
  Sparkles,
  Trophy,
  Sun,
  Moon,
  Bell,
  UserRound,
  WifiOff,
  X,
  ChevronDown,
  Download,
} from 'lucide-react'
import { useLive, useResource, api, path, read, save } from './live'
import { Scorecard, Hero, Probability, Summary, Charts } from './Score'
import { Board, Chat, Feed, Ask, Predict, Digest } from './Fans'
import { Admin, Login, Preferences, shareScore } from './Account'
import { Brand, Retry, Loading } from './common'
import { Replay, Matchups, AudioOptions, ToolRail, useAudio } from './MatchTools'
import { nextOver } from '../shared/cricket'
import './styles.css'
import './extras.css'

const tabs = [
  ['Live', Radio],
  ['Feed', List],
  ['Predict', Target],
  ['Chat', MessageCircle],
  ['Ask', Sparkles],
  ['Board', Trophy],
]
const active = () => location.hash.slice(1) || 'live'
const names = tabs.map(([v]) => v.toLowerCase())
function App() {
  const [view, setView] = useState(active()),
    [theme, setTheme] = useState(read('theme', 'dark')),
    [session, setSession] = useState(read('session')),
    [dialog, setDialog] = useState(''),
    [install, setInstall] = useState(null)
  const [toast, setToast] = useState(null),
    [bursts, setBursts] = useState([]),
    [missed, setMissed] = useState(0)
  const timeout = useRef()
  const user = session?.user
  const chat = useResource(path + '/chat'),
    board = useResource(path + '/leaderboard', user?.id),
    picks = useResource(user ? path + '/predictions' : null, user?.id)
  const [pollEvent, setPollEvent] = useState(null)
  const notify = (text, action) => {
    clearTimeout(timeout.current)
    setToast({ text, action })
    timeout.current = setTimeout(() => setToast(null), action ? 7500 : 3400)
  }
  function onEvent(e) {
    if (e.type === 'poll') setPollEvent(e)
    if (e.type === 'chat')
      chat.setData((a) => (a?.some((m) => m.id === e.id) ? a : [...(a || []), e].slice(-100)))
    if (e.type === 'leaderboard') {
      board.setData(e.rows)
      if (user) board.retry()
    }
    if (e.type === 'prediction_result' && e.user_id === user?.id) {
      notify('Over ' + (e.over + 1) + ' · ' + e.runs + ' runs · +' + e.points + ' pts')
      picks.retry()
    }
    if (e.type === 'wicket') {
      notify('Wicket! ' + e.dismissed + ' is out.')
      if (read('alerts') && !read('push') && window.Notification?.permission === 'granted') {
        try {
          new Notification('Wicket! · Krikbuzz Live', {
            body: e.dismissed + ' is out.',
            icon: '/icon-192.png',
          })
        } catch {}
      }
    }
    if (e.type === 'reactions') {
      const t = Date.now()
      setBursts((a) => [
        ...a,
        ...Object.entries(e.counts).map(([emoji, count]) => ({
          emoji,
          count,
          t,
          id: t + emoji,
          offset: Math.random() * 70,
        })),
      ])
      setTimeout(() => setBursts((a) => a.filter((b) => b.t !== t)), 1500)
    }
    if (e.type === 'connected') {
      chat.retry()
      board.retry()
      picks.retry()
      if (e.missed) {
        setMissed(e.missed)
        notify('Back live, caught up ' + e.missed + (e.missed === 1 ? ' ball' : ' balls'), () =>
          setDialog('missed'),
        )
      }
    }
  }
  const { match: m, balls, status, retry, identify } = useLive(onEvent)
  const audio = useAudio(balls, status)
  const next = m && nextOver(m.scoreboard)
  const poll = useResource(
    next ? path + '/poll?innings=' + next.innings + '&over=' + next.over : null,
    m?.game + '-' + status,
  )
  const validPoll = (p) =>
    next && p?.game === m?.game && p?.innings === next.innings && p?.over === next.over
  const voteCount = (p) => p.rows.reduce((n, x) => n + x.votes, 0)
  const crowd = [poll.data, pollEvent].filter(validPoll).sort((a, b) => voteCount(b) - voteCount(a))[0]
  function finish(data) {
    save('session', data)
    setSession(data)
    identify(data?.token)
    setDialog('')
    if (!data && active() === 'admin') location.hash = 'live'
  }
  useEffect(() => {
    const navigate = () => {
      setView(active())
      window.scrollTo(0, 0)
    }
    const prompt = (e) => {
      e.preventDefault()
      setInstall(e)
    }
    const done = () => setInstall(null)
    const expired = () => {
      finish(null)
      notify('Your session ended. Please log in again.')
    }
    window.addEventListener('hashchange', navigate)
    window.addEventListener('beforeinstallprompt', prompt)
    window.addEventListener('appinstalled', done)
    window.addEventListener('session-expired', expired)
    if (read('session'))
      api('/auth/me').catch((e) => {
        if (e.status === 401) expired()
      })
    return () => {
      window.removeEventListener('hashchange', navigate)
      window.removeEventListener('beforeinstallprompt', prompt)
      window.removeEventListener('appinstalled', done)
      window.removeEventListener('session-expired', expired)
    }
  }, [])
  useEffect(() => {
    document.documentElement.dataset.theme = theme
    save('theme', theme)
  }, [theme])
  const login = () => setDialog('login'),
    close = () => setDialog('')
  const page =
    view === 'admin' && user?.role === 'admin' ? 'admin' : names.includes(view) ? view : 'live'
  const s = m?.scoreboard
  const predict = m && (
    <Predict
      m={m}
      picks={picks}
      crowd={crowd}
      user={user}
      login={login}
      notify={notify}
      history={page === 'predict'}
    />
  )
  const boardView = <Board state={board} user={user} mini={page !== 'board'} />
  const chatView = (
    <Chat state={chat} user={user} login={login} notify={notify} compact={page !== 'chat'} />
  )
  const rail = <ToolRail open={setDialog} audio={audio.mode} />
  const feed = (
    <Feed rail={rail} balls={balls} mini={page !== 'feed'} catchUp={() => setDialog('digest')} />
  )
  const stats = m && (
    <>
      <Scorecard s={s} rail={rail} />
      <Summary rows={m.summaries} />
    </>
  )
  const graphs = m && <Charts s={s} balls={balls} />
  const prob = m && <Probability s={s} />
  return (
    <>
      <header>
        <div className="wrap top">
          <Brand />
          <nav aria-label="Match centre">
            {tabs.map(([label, Icon]) => (
              <a
                key={label}
                href={'#' + label.toLowerCase()}
                aria-current={page === label.toLowerCase() ? 'page' : undefined}
              >
                <Icon size={18} strokeWidth={2} />
                {label}
              </a>
            ))}
          </nav>
          <div className="tools">
            <button
              className="icon"
              onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
              title="Switch theme"
              aria-label="Switch theme"
            >
              {theme === 'dark' ? <Sun size={20} /> : <Moon size={20} />}
            </button>
            <button
              className="icon"
              onClick={() => setDialog('settings')}
              title="Wicket notifications"
              aria-label="Wicket notifications"
            >
              <Bell size={20} />
              {read('alerts') && <i />}
            </button>
            <span className="rule" />
            {user ? (
              <button className="secondary account" onClick={() => setDialog('settings')}>
                <span className="truncate">{user.name}</span>
                <ChevronDown size={16} />
              </button>
            ) : (
              <button className="primary login" onClick={login}>
                <UserRound size={17} strokeWidth={2.4} /> Log in
              </button>
            )}
          </div>
        </div>
      </header>
      <main className="wrap">
        <h1 className="sr-only">Krikbuzz Live · Mumbai Mavericks vs Delhi Dynamos</h1>
        {status !== 'live' && status !== 'connecting' && (
          <div className="banner" role="status">
            <WifiOff size={18} />
            {status === 'offline'
              ? 'Offline, showing last known score'
              : 'Reconnecting… Showing the last saved score.'}
            <button onClick={retry}>Retry</button>
          </div>
        )}
        {!m ? (
          status === 'error' || status === 'offline' ? (
            <Retry retry={retry} label="Match unavailable" />
          ) : (
            <section className="panel">
              <Loading />
              <Loading />
            </section>
          )
        ) : (
          <>
            <Hero
              match={m}
              status={status}
              bursts={bursts}
              notify={notify}
              share={() =>
                shareScore(m, notify).catch((e) => {
                  if (e.name !== 'AbortError') notify('Couldn’t share the score. Please retry.')
                })
              }
            />
            <div className={'layout page-' + page}>
              <div className="stack" key={page}>
                {page === 'live' && (
                  <>
                    {stats}
                    {feed}
                    {graphs}
                  </>
                )}
                {page === 'feed' && feed}
                {page === 'predict' && predict}
                {page === 'ask' && (
                  <>
                    <Ask notify={notify} match={m} balls={balls} status={status} />
                    {graphs}
                  </>
                )}
                {page === 'chat' && chatView}
                {page === 'board' && boardView}
                {page === 'admin' && <Admin m={m} notify={notify} />}
              </div>
              <aside className="stack">
                {page === 'predict' || page === 'board' ? (
                  <>
                    {page === 'predict' ? boardView : predict}
                    {prob}
                  </>
                ) : page === 'live' ? (
                  <>
                    {prob}
                    {predict}
                    {chatView}
                  </>
                ) : (
                  <>
                    {prob}
                    {page === 'feed' ? predict : feed}
                  </>
                )}
              </aside>
            </div>
            <footer>
              <span>Simulated T20 match · Krikbuzz Live</span>
              {install && (
                <button className="text-action" onClick={() => install.prompt()}>
                  <Download size={16} /> Install app
                </button>
              )}
            </footer>
          </>
        )}
      </main>
      {dialog === 'replay' && m && <Replay m={m} balls={balls} close={close} />}
      {dialog === 'duel' && <Matchups balls={balls} close={close} />}
      {dialog === 'audio' && <AudioOptions audio={audio} close={close} />}
      {audio.mode && !dialog && (
        <button aria-label="Stop live audio" className="radio-stop" onClick={() => audio.start('')}>
          <Radio size={16} />
          Stop audio
        </button>
      )}
      {dialog === 'login' && <Login finish={finish} close={close} />}
      {dialog === 'settings' && (
        <Preferences
          user={user}
          install={install}
          notify={notify}
          close={close}
          logout={() => finish(null)}
        />
      )}
      {['digest', 'missed'].includes(dialog) && (
        <Digest balls={balls} count={dialog === 'missed' ? missed : 0} close={close} />
      )}
      {toast && (
        <div role="status" className="toast">
          {toast.text}
          {toast.action && (
            <button
              className="text-action"
              onClick={() => {
                toast.action()
                setToast(null)
              }}
            >
              Recap
            </button>
          )}
          <button className="icon" onClick={() => setToast(null)} aria-label="Dismiss">
            <X size={17} />
          </button>
        </div>
      )}
    </>
  )
}
class Boundary extends React.Component {
  state = { error: false }
  static getDerivedStateFromError() {
    return { error: true }
  }
  render() {
    return this.state.error ? (
      <Retry label="Something went wrong" retry={() => location.reload()} />
    ) : (
      this.props.children
    )
  }
}
createRoot(document.querySelector('#root')).render(
  <Boundary>
    <App />
  </Boundary>,
)
if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {})
