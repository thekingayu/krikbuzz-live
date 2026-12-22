import { useEffect, useRef, useState, useCallback } from 'react'

export const read = (key, def = null) => {
  try {
    return JSON.parse(localStorage.getItem('kb:' + key)) ?? def
  } catch {
    return def
  }
}
export const save = (key, x) => {
  try {
    localStorage.setItem('kb:' + key, JSON.stringify(x))
  } catch {}
}
export const path = '/matches/demo'
export async function api(url, body, method) {
  const signingIn = ['/auth/login', '/auth/signup', '/auth/key'].includes(url)
  const session = signingIn ? null : read('session')
  const r = await fetch('/api' + url, {
    method: method || (body ? 'POST' : 'GET'),
    headers: {
      'Content-Type': 'application/json',
      ...(session ? { Authorization: 'Bearer ' + session.token } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(signingIn ? 20000 : 12000),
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
        : r.status === 422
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
  const socket = useRef(),
    handler = useRef()
  handler.current = onEvent
  const lastSeq = useRef(
    cached.current.match
      ? Math.min(read('seq', cached.current.match.seq), cached.current.match.seq)
      : 0,
  )
  useEffect(() => {
    if (!match) return
    const data = { match, balls: balls.filter((b) => b.game === match.game) }
    cached.current = data
    // A ball, its line and the scoreboard arrive together. Serialize only the
    // completed snapshot, outside the render that paints the live update.
    const write = setTimeout(() => save('cache', data), 80)
    return () => clearTimeout(write)
  }, [match, balls])
  useEffect(() => {
    let stop = false,
      timer,
      watchdog,
      attempt = 0,
      first = !cached.current.match,
      syncing = true,
      missed = 0
    function later() {
      if (stop) return
      setStatus(!navigator.onLine ? 'offline' : cached.current.match ? 'reconnecting' : 'error')
      clearTimeout(timer)
      timer = setTimeout(
        connect,
        Math.min(15000, 600 * 2 ** Math.min(6, attempt++)) * (0.7 + Math.random() * 0.6),
      )
    }
    async function connect() {
      if (stop || !navigator.onLine) return later()
      try {
        if (first) {
          const { balls: history, ...snapshot } = await api(path + '?include=balls')
          if (stop) return
          lastSeq.current = snapshot.seq
          save('seq', snapshot.seq)
          setMatch(snapshot)
          setBalls(history.filter((b) => b.seq <= snapshot.seq))
          first = false
        }
        if (stop) return
        syncing = true
        missed = 0
        const ws = new WebSocket(
          (location.protocol === 'https:' ? 'wss://' : 'ws://') +
            location.host +
            '/ws?matchId=demo&since=' +
            lastSeq.current,
        )
        function watch() {
          clearTimeout(watchdog)
          watchdog = setTimeout(() => ws.close(), 45000)
        }
        watch()
        socket.current = ws
        ws.onopen = () => {
          const token = read('session')?.token
          if (token) ws.send(JSON.stringify({ type: 'auth', token }))
        }
        ws.onmessage = (e) => {
          if (stop) return
          watch()
          const m = JSON.parse(e.data)
          if (m.type === 'ball') {
            if (m.seq <= lastSeq.current) return
            if (m.seq !== lastSeq.current + 1) {
              ws.close()
              return
            }
            lastSeq.current = m.seq
            save('seq', m.seq)
            if (syncing) missed++
            setBalls((a) => [...a.filter((b) => b.game === m.game), m].slice(-600))
          } else if (m.type === 'scoreboard') {
            // A live ball can overtake the final replay snapshot. Keep the
            // newer score and still acknowledge the end of catch-up.
            if (m.match.seq >= lastSeq.current) {
              setMatch(m.match)
              setBalls((a) => a.filter((b) => b.game === m.match.game))
            }
            if (syncing && m.caughtUp !== undefined) {
              syncing = false
              attempt = 0
              setStatus('live')
              handler.current({ type: 'connected', missed })
            }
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
          } else if (!syncing) handler.current(m)
        }
        ws.onclose = (e) => {
          clearTimeout(watchdog)
          if (e.code === 4001) {
            first = true
            lastSeq.current = 0
          }
          later()
        }
        ws.onerror = () => ws.close()
      } catch {
        later()
      }
    }
    const online = () => setRetry((n) => n + 1)
    const offline = () => {
      setStatus('offline')
      socket.current?.close()
    }
    window.addEventListener('online', online)
    window.addEventListener('offline', offline)
    connect()
    return () => {
      stop = true
      clearTimeout(timer)
      clearTimeout(watchdog)
      socket.current?.close()
      window.removeEventListener('online', online)
      window.removeEventListener('offline', offline)
    }
  }, [retry])
  function identify(token) {
    if (socket.current?.readyState === 1)
      socket.current.send(JSON.stringify({ type: 'auth', token }))
  }
  return { match, balls, status, retry: () => setRetry((n) => n + 1), identify }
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
          sub = await reg.pushManager.subscribe({
            userVisibleOnly: true,
            applicationServerKey: Uint8Array.from(
              atob(key.replace(/-/g, '+').replace(/_/g, '/')),
              (ch) => ch.charCodeAt(0),
            ),
          })
        }
        await api('/push', sub.toJSON())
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
  save('push', push)
  save('alerts', enabled)
  return push
}
