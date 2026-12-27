import { useEffect, useRef, useState, useCallback } from 'react'
import { startStream } from './stream'

import { channels, featured } from '../shared/fixtures'
const params = new URLSearchParams(globalThis.location?.search)
const requested = params.get('match')
export const matchId = channels.includes(requested)
  ? requested
  : params.has('game')
    ? 'demo'
    : featured
const storageKey = (key) =>
  'kb:' +
  (matchId !== 'demo' && ['cache', 'bookmarks', 'recent', 'seq'].includes(key)
    ? matchId + ':'
    : '') +
  key
export const read = (key, def = null) => {
  try {
    if ((key === 'push' || key === 'alerts') && read('alertChannel', 'demo') !== matchId) return def
    return JSON.parse(localStorage.getItem(storageKey(key))) ?? def
  } catch {
    return def
  }
}
export const save = (key, x) => {
  try {
    localStorage.setItem(storageKey(key), JSON.stringify(x))
  } catch {}
}
export const path = '/matches/' + matchId
export async function api(url, body, method, signal) {
  const signingIn = ['/auth/login', '/auth/signup', '/auth/key'].includes(url)
  const session = signingIn ? null : read('session')
  const audio = body instanceof Uint8Array
  const r = await fetch('/api' + url, {
    method: method || (body ? 'POST' : 'GET'),
    headers: {
      'Content-Type': audio ? 'audio/wav' : 'application/json',
      ...(session ? { Authorization: 'Bearer ' + session.token } : {}),
    },
    body: audio ? body : body ? JSON.stringify(body) : undefined,
    signal: signal ?? AbortSignal.timeout(signingIn ? 20000 : 12000),
  }).catch((e) => {
    if (e.name === 'TimeoutError') throw Error('The server took too long. Please retry.')
    throw Error('Could not reach the match. Check your connection and retry.')
  })
  if (!r.headers.get('content-type')?.includes('application/json'))
    throw Error('The match server is temporarily unavailable. Please retry.')
  const data = await r.json()
  if (!r.ok) {
    const msg =
      r.status === 429
        ? 'Slow down. Try again in ' + r.headers.get('Retry-After') + 's.'
        : r.status === 422 && data.reason
          ? data.error + ' · ' + data.reason
          : data.error === 'locked'
            ? 'That over has already started.'
            : data.error
    if (r.status === 401 && session?.token && read('session')?.token === session.token)
      window.dispatchEvent(new Event('session-expired'))
    throw Object.assign(new Error(msg || 'Please try again'), { status: r.status })
  }
  if (url === path + '/ask' && r.headers.get('X-Answer-Source') === 'Gemini') data.generated = true
  return data
}
export function useResource(url, key) {
  const [data, setData] = useState(null),
    [error, setError] = useState(false),
    [nonce, setNonce] = useState(0)
  const retry = useCallback(() => setNonce((n) => n + 1), [])
  useEffect(() => {
    let cancelled = false
    setError(false)
    if (!url) {
      setData(null)
      return
    }
    api(url)
      .then((d) => {
        if (!cancelled) setData(d)
      })
      .catch(() => {
        if (!cancelled) setError(true)
      })
    return () => {
      cancelled = true
    }
  }, [url, key, nonce])
  return { data, setData, error, retry }
}

export function useLive(onEvent) {
  const cached = useRef(null)
  if (!cached.current) cached.current = read('cache', {})
  const [match, setMatch] = useState(cached.current.match),
    [balls, setBalls] = useState(cached.current.balls || [])
  const [status, setStatus] = useState(navigator.onLine ? 'connecting' : 'offline'),
    [retry, setRetry] = useState(0)
  const stream = useRef(),
    handler = useRef()
  handler.current = onEvent
  useEffect(() => {
    if (!match) return
    // Cache an atomic score and feed. A ball can precede its scoreboard.
    const data = { match, balls: balls.filter((b) => b.game === match.game && b.seq <= match.seq) }
    if (match.seq >= match.startSeq && data.balls.at(-1)?.seq !== match.seq) return
    cached.current = data
    const write = setTimeout(() => {
      save('cache', data)
      save('seq', match.seq)
    }, 80)
    return () => clearTimeout(write)
  }, [match, balls])
  useEffect(() => {
    function emit(m) {
      if (m.type === 'snapshot') {
        setMatch(m.match)
        setBalls((a) => [
          ...a.filter((b) => b.game === m.match.game && b.seq <= m.after),
          ...m.balls,
        ])
      } else if (m.type === 'ball') {
        setBalls((a) => [...a.filter((b) => b.game === m.game && b.seq < m.seq), m].slice(-600))
      } else if (m.type === 'scoreboard') {
        setMatch(m.match)
        setBalls((a) => a.filter((b) => b.game === m.match.game))
      } else if (m.type === 'commentary') {
        setBalls((a) =>
          a.map((b) =>
            b.seq === m.seq ? { ...b, commentary: m.text, generated: m.generated } : b,
          ),
        )
      } else if (m.type === 'innings_summary') {
        setMatch((s) =>
          s && s.game === m.game
            ? { ...s, summaries: [...s.summaries.filter((x) => x.innings !== m.innings), m] }
            : s,
        )
      } else handler.current(m)
    }
    const { match: saved, balls: rows } = cached.current
    const valid =
      saved &&
      (saved.seq < saved.startSeq ||
        (rows?.at(-1)?.seq === saved.seq &&
          rows[0]?.seq === saved.startSeq &&
          rows.length === saved.seq - saved.startSeq + 1))
    const client = startStream({
      initial: valid ? saved : null,
      initialBalls: rows,
      lastBallAt: rows?.at(-1)?.ts,
      online: () => navigator.onLine,
      open: (since) =>
        new WebSocket(
          (location.protocol === 'https:' ? 'wss://' : 'ws://') +
            location.host +
            '/ws?matchId=' +
            matchId +
            '&compact=1&since=' +
            since,
        ),
      fetchScore: (since, signal) =>
        api(path + '?include=balls&since=' + since, null, 'GET', signal),
      emit,
      token: () => read('session')?.token,
      status: setStatus,
    })
    stream.current = client
    const online = () => setRetry((n) => n + 1)
    const offline = () => {
      client.stop()
      setStatus('offline')
    }
    const visible = () => {
      if (!document.hidden) client.resume()
    }
    window.addEventListener('online', online)
    window.addEventListener('offline', offline)
    window.addEventListener('pageshow', visible)
    document.addEventListener('visibilitychange', visible)
    return () => {
      client.stop()
      window.removeEventListener('online', online)
      window.removeEventListener('offline', offline)
      window.removeEventListener('pageshow', visible)
      document.removeEventListener('visibilitychange', visible)
    }
  }, [retry])
  function identify(token) {
    stream.current?.identify(token ?? null)
  }
  return { match, balls, status, retry: () => setRetry((n) => n + 1), identify }
}

// Mobile browsers can support persistent service worker notifications while
// rejecting the page-level Notification constructor. Use the same tag as push.
export async function showWicket(e) {
  const title = 'Wicket! · Krikbuzz Live'
  const options = {
    body: e.dismissed + ' is out! Wicket for ' + e.bowler + '.',
    icon: '/icon-192.png',
    tag: 'wicket-' + matchId + '-' + e.seq,
    data: { id: matchId },
  }
  const worker = await navigator.serviceWorker?.getRegistration()
  if (worker?.active) return worker.showNotification(title, options)
  new Notification(title, options)
}

export async function alerts(enabled) {
  if (!('Notification' in window)) throw Error('Notifications are unavailable in this browser.')
  if (enabled && (await Notification.requestPermission()) !== 'granted')
    throw Error('Notification permission is off.')
  let push = false
  if ('serviceWorker' in navigator && 'PushManager' in window) {
    try {
      const reg = await Promise.race([
        navigator.serviceWorker.ready,
        new Promise((_, reject) => setTimeout(reject, 2500)),
      ])
      let sub = await reg.pushManager.getSubscription()
      if (enabled) {
        if (!sub) {
          const { key } = await api('/push/key')
          sub = await Promise.race([
            reg.pushManager.subscribe({
              userVisibleOnly: true,
              applicationServerKey: Uint8Array.from(
                atob(key.replace(/-/g, '+').replace(/_/g, '/')),
                (ch) => ch.charCodeAt(0),
              ),
            }),
            new Promise((_, reject) => setTimeout(reject, 6000)),
          ])
        }
        await api('/push', { ...sub.toJSON(), matchId })
        push = true
      } else if (sub) {
        const endpoint = sub.endpoint
        await sub.unsubscribe()
        await api('/push', { endpoint }, 'DELETE')
      }
    } catch {
      if (!enabled) throw Error('Could not update push settings. Please retry.')
    }
  }
  save('alertChannel', matchId)
  save('push', push)
  save('alerts', enabled)
  return push
}
