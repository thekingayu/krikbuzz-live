import React, { useState, useEffect, useRef } from 'react'
import { createRoot } from 'react-dom/client'
import {
  CalendarDays,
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
  ChartNoAxesCombined,
  Users,
  History,
  LayoutGrid,
  Heart,
  ArrowUp,
} from 'lucide-react'
import { matchId, useLive, useResource, api, path, read, save, showWicket } from './live'
import { Scorecard, Hero, Probability, Summary, Charts } from './Score'
import { Board, Chat, Feed, Ask, Predict, Digest } from './Fans'
import { Admin, Login, Preferences, shareScore } from './Account'
import { matchInfo, fixtureFor, matchUrl } from '../shared/fixtures'
import { CompetitionBar, Matches, Results } from './Fixtures'
import { FixtureContext, Brand, Retry, Loading, Modal } from './common'
import { InstallApp, isStandalone } from './InstallApp'
import { Replay, Matchups, AudioOptions, ToolRail, useAudio } from './MatchTools'
import { nextOver } from '../shared/cricket'
import './styles.css'
import './extras.css'
import { AnalysisPage, ScoreRibbon, LivePulse } from './DataPages'
import { pages, titleFor } from '../shared/pages'
import './data.css'
import './footer.css'

const tabs = [
  ['Live', Radio],
  ['Matches', CalendarDays],
  ['Analytics', ChartNoAxesCombined],
  ['Players', Users],
  ['History', History],
  ['Feed', List],
  ['Predict', Target],
  ['Chat', MessageCircle],
  ['Ask', Sparkles],
  ['Board', Trophy],
]
const active = () => {
  const hash = location.hash.slice(1)
  const route = location.pathname.slice(1).replace(/\.html$/, '')
  return Object.hasOwn(pages, hash) ? hash : Object.hasOwn(pages, route) ? route : 'live'
}
const phoneTabs = ['Live', 'Analytics', 'Predict', 'Ask']
const names = tabs.map(([v]) => v.toLowerCase())
function Footer({ download }) {
  function toTop() {
    document.querySelector('main')?.focus({ preventScroll: true })
    window.scrollTo({
      top: 0,
      behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches
        ? 'instant'
        : 'smooth',
    })
  }
  return (
    <footer className="match-footer wrap">
      <div className="footer-main">
        <div className="footer-brand">
          <Brand />
          <p>Simulated T20 cricket · Leagues & internationals</p>
          <button className="footer-download" onClick={download}>
            <Download size={16} /> Download app
          </button>
        </div>
        <div className="footer-links">
          <h2>Match centre</h2>
          <a href="/live">Live score</a>
          <a href="/matches">All matches</a>
          <a href="/feed">Ball by ball</a>
          <a href="/history">Match history</a>
        </div>
        <div className="footer-links">
          <h2>Explore</h2>
          <a href="/analytics">Analytics</a>
          <a href="/players">Players</a>
          <a href="/ask">Ask the match</a>
        </div>
        <div className="footer-links">
          <h2>Fan zone</h2>
          <a href="/predict">Predictions</a>
          <a href="/board">Leaderboard</a>
          <a href="/chat">Fan chat</a>
        </div>
      </div>
      <div className="footer-credit">
        <span>
          Made with <Heart className="beating-heart" size={16} fill="currentColor" aria-hidden />
          <span className="sr-only">love</span> by <b>Ayush</b>
        </span>
        <button onClick={toTop}>
          Back to top <ArrowUp size={15} />
        </button>
      </div>
    </footer>
  )
}
function App() {
  const [view, setView] = useState(active()),
    [theme, setTheme] = useState(read('theme', 'dark')),
    [session, setSession] = useState(read('session')),
    [dialog, setDialog] = useState(() =>
      new URLSearchParams(location.search).get('install') === '1' ? 'install' : '',
    ),
    [install, setInstall] = useState(null),
    [installed, setInstalled] = useState(isStandalone)
  const download = () => setDialog('install')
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
  const connected = useRef(false)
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
        showWicket(e).catch(() => {})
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
      if (connected.current || e.missed) {
        chat.retry()
        board.retry()
        picks.retry()
      }
      connected.current = true
      if (e.missed) {
        setMissed(e.missed)
        notify('Back live, caught up ' + e.missed + (e.missed === 1 ? ' ball' : ' balls'), () =>
          setDialog('missed'),
        )
      }
    }
  }
  const { match: m, balls, status, retry, identify } = useLive(onEvent)
  const fixture = m ? matchInfo(m) : fixtureFor(matchId)
  const audio = useAudio(balls, status)
  const next = m && nextOver(m.scoreboard)
  const poll = useResource(
    next ? path + '/poll?innings=' + next.innings + '&over=' + next.over : null,
    m?.game,
  )
  const validPoll = (p) =>
    next && p?.game === m?.game && p?.innings === next.innings && p?.over === next.over
  const voteCount = (p) => p.rows.reduce((n, x) => n + x.votes, 0)
  const crowd = [poll.data, pollEvent]
    .filter(validPoll)
    .sort((a, b) => voteCount(b) - voteCount(a))[0]
  function finish(data) {
    save('session', data)
    setSession(data)
    identify(data?.token)
    setDialog('')
    if (!data && active() === 'admin') location.assign('/live')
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
    const done = () => {
      setInstall(null)
      setInstalled(true)
    }
    const url = new URL(location.href)
    if (url.searchParams.has('install')) {
      url.searchParams.delete('install')
      history.replaceState({}, '', url)
    }
    const expired = () => {
      finish(null)
      notify('Your session ended. Please log in again.')
    }
    // Preserve the WebSocket and hands-free commentary when moving between pages.
    // Direct visits, modified clicks and reloads use the standalone HTML entry points.
    const go = (e) => {
      const link = e.target.closest('a[href]')
      if (
        !link ||
        e.defaultPrevented ||
        e.button !== 0 ||
        e.metaKey ||
        e.altKey ||
        e.ctrlKey ||
        e.shiftKey ||
        link.target ||
        link.hasAttribute('download')
      )
        return
      const dest = new URL(link.href)
      if (dest.origin !== location.origin || !Object.hasOwn(pages, dest.pathname.slice(1))) return
      if (dest.searchParams.has('match') && dest.searchParams.get('match') !== matchId) return
      dest.searchParams.set('match', matchId)
      e.preventDefault()
      history.pushState({}, '', dest)
      setDialog('')
      navigate()
      setNavigation((n) => n + 1)
      requestAnimationFrame(() => document.querySelector('main')?.focus({ preventScroll: true }))
    }
    const back = () => {
      setDialog('')
      navigate()
      setNavigation((n) => n + 1)
    }
    if (Object.hasOwn(pages, location.hash.slice(1)))
      history.replaceState({}, '', '/' + active() + location.search)
    document.addEventListener('click', go)
    window.addEventListener('popstate', back)
    window.addEventListener('hashchange', navigate)
    window.addEventListener('beforeinstallprompt', prompt)
    window.addEventListener('appinstalled', done)
    window.addEventListener('session-expired', expired)
    if (read('session')) api('/auth/me').catch(() => {})
    return () => {
      document.removeEventListener('click', go)
      window.removeEventListener('popstate', back)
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
  const [navigation, setNavigation] = useState(0)
  useEffect(() => {
    document.title = titleFor(page)
  }, [page])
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
      <Scorecard
        s={s}
        rail={rail}
        download={() =>
          shareScore(m, notify, true).catch(() => notify('Couldn’t save the score. Please retry.'))
        }
      />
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
                className={phoneTabs.includes(label) ? 'primary-tab' : 'wide-tab'}
                href={matchUrl(label.toLowerCase(), matchId)}
                aria-current={page === label.toLowerCase() ? 'page' : undefined}
              >
                <Icon size={18} strokeWidth={2} />
                {label}
              </a>
            ))}
            <button
              className={
                'all-pages ' + (phoneTabs.some((t) => t.toLowerCase() === page) ? '' : 'on')
              }
              onClick={() => setDialog('pages')}
              aria-label="More pages"
            >
              <LayoutGrid size={19} />
              More
            </button>
          </nav>
          <div className="tools">
            <button
              className="icon get-app"
              title="Download app"
              aria-label="Download app"
              onClick={download}
            >
              <Download size={20} />
            </button>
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
      {dialog === 'pages' && (
        <Modal title="All pages" close={close}>
          <div className="menu-grid">
            {tabs.map(([label, Icon]) => (
              <a
                key={label}
                href={matchUrl(label.toLowerCase(), matchId)}
                aria-current={page === label.toLowerCase() ? 'page' : undefined}
              >
                <Icon size={23} />
                {label}
              </a>
            ))}
          </div>
          <button className="menu-download secondary" onClick={download}>
            <Download size={18} /> Download app
          </button>
        </Modal>
      )}
      <FixtureContext.Provider value={fixture}>
        <main className="wrap" tabIndex={-1}>
          <h1 className="sr-only">Krikbuzz Live · {fixture.teams.join(' vs ')} Dynamos</h1>
          {status !== 'live' && status !== 'connecting' && (
            <div className="banner" role="status">
              <WifiOff size={18} />
              {status === 'offline'
                ? 'Offline, showing last known score'
                : status === 'polling'
                  ? 'Updating scores while the live connection recovers.'
                  : 'Reconnecting… Showing the last saved score.'}
              <button onClick={retry}>Retry</button>
            </div>
          )}
          {page !== 'history' && page !== 'matches' && <CompetitionBar fixture={fixture} />}
          {page === 'matches' ? (
            <Matches m={m} />
          ) : page === 'history' ? (
            <Results game={m?.game} />
          ) : !m ? (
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
              {page === 'live' ? (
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
              ) : (
                <ScoreRibbon match={m} status={status} />
              )}
              {page === 'live' && <LivePulse m={m} balls={balls} />}
              {page === 'analytics' || page === 'players' ? (
                <AnalysisPage key={page + navigation} page={page} m={m} balls={balls} />
              ) : (
                <div className={'layout page-' + page}>
                  <div className="stack" key={page + navigation}>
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
                      <Ask notify={notify} match={m} balls={balls} status={status} />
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
              )}
            </>
          )}
        </main>
        <Footer download={download} />
        {dialog === 'install' && (
          <InstallApp
            close={close}
            prompt={install}
            installed={installed}
            clear={() => setInstall(null)}
          />
        )}
        {dialog === 'replay' && m && <Replay m={m} balls={balls} close={close} />}
        {dialog === 'duel' && <Matchups balls={balls} close={close} />}
        {dialog === 'audio' && <AudioOptions audio={audio} close={close} />}
        {audio.mode && !dialog && (
          <button
            aria-label="Stop live audio"
            className="radio-stop"
            onClick={() => audio.start('')}
          >
            <Radio size={16} />
            Stop audio
          </button>
        )}
      </FixtureContext.Provider>
      {dialog === 'login' && <Login finish={finish} close={close} />}
      {dialog === 'settings' && (
        <Preferences
          user={user}
          download={download}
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
