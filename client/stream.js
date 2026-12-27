import { scoreboard } from '../shared/scoreboard.js'
import { matchInfo } from '../shared/fixtures.js'
import { template } from '../shared/cricket.js'

// A responsive socket is one that advances the score. Heartbeats, reactions
// and AI text are useful, but none of them prove a new score was delivered.
export function startStream({
  initial,
  initialBalls = [],
  lastBallAt,
  open,
  fetchScore,
  emit,
  status,
  online,
  token,
}) {
  // Keep an old score visible offline, but on a cold visit load the active game
  // in one response instead of replaying thousands of balls from prior games.
  const oldCache = lastBallAt != null && Date.now() - lastBallAt > 60000
  let head = oldCache ? null : initial
  let history = head ? initialBalls.slice() : []
  let seq = head?.seq ?? 0
  let ws, reconnect, watch, probe, poll, request
  let stopped = false,
    attempt = 0,
    syncing = true,
    missed = 0,
    backingUp = false
  let lastProgress = Date.now()
  const staleMs = () =>
    head?.status === 'paused' ? 20000 : Math.max(3700, (head?.speed || 2500) + 1300)
  const arm = (expectBall = false) => {
    clearTimeout(watch)
    clearTimeout(probe)
    if (stopped || !online()) return
    watch = setTimeout(stale, staleMs())
    // A delayed WebSocket frame can hold up everything behind it. Race one
    // score read over HTTPS only after a live ball misses its usual cadence.
    // Stagger the reads across fans and leave the hard stall timer in place.
    if (expectBall && head.status === 'live') {
      probe = setTimeout(
        () => {
          if (!syncing && !backingUp && head.status === 'live' && !globalThis.document?.hidden)
            refresh(true)
        },
        (head.speed || 2500) + 280 + Math.random() * 60,
      )
    }
  }
  function drop() {
    clearTimeout(probe)
    const old = ws
    ws = null
    if (old) {
      old.onopen = old.onmessage = old.onerror = old.onclose = null
      old.close()
    }
  }
  function retry() {
    drop()
    if (stopped || !online() || reconnect) return
    const delay = Math.min(10000, 500 * 2 ** Math.min(5, attempt++))
    reconnect = setTimeout(connect, delay * (0.8 + Math.random() * 0.4))
  }
  function stale() {
    if (stopped || !online()) return
    // Never wait for a stalled WebSocket's close handshake. Poll only while the
    // stream is unhealthy, and let a fresh socket resume at the same cursor.
    if (!backingUp) {
      backingUp = true
      status(head ? 'reconnecting' : 'connecting')
      retry()
    } else if (ws) retry()
    refresh()
    arm()
  }
  function healthy(expectBall = false) {
    lastProgress = Date.now()
    backingUp = false
    attempt = 0
    clearTimeout(poll)
    arm(expectBall)
    status('live')
  }
  function refresh(early = false) {
    if (request || stopped || !online()) return
    clearTimeout(poll)
    const after = head?.seq ?? 0
    const controller = new AbortController()
    request = controller
    const limit = setTimeout(() => controller.abort(), early ? 800 : head ? 4300 : 10000)
    Promise.resolve()
      .then(() => fetchScore(after, controller.signal))
      .then((data) => {
        if (stopped || controller.signal.aborted || !online()) return
        const { balls, ...snapshot } = data
        // A slower fallback response must never roll a recovered socket back.
        if (snapshot.seq < seq || (head && snapshot.seq === head.seq && !backingUp)) return
        const start = Math.max(after, snapshot.startSeq - 1)
        if (balls.length !== snapshot.seq - start || balls.some((b, i) => b.seq !== start + i + 1))
          throw Error('Incomplete catch-up')
        head = snapshot
        seq = snapshot.seq
        history = history.filter((b) => b.game === head.game && b.seq <= start).concat(balls)
        emit({ type: 'snapshot', match: head, balls, after: start })
        if (backingUp) status('polling')
        if (!ws && !reconnect) connect()
      })
      .catch(() => {
        if (stopped || !online() || (head && !backingUp)) return
        backingUp = true
        status(head ? 'reconnecting' : 'error')
      })
      .finally(() => {
        clearTimeout(limit)
        if (request !== controller) return
        request = null
        if (!stopped && online() && backingUp) poll = setTimeout(refresh, 1250)
      })
  }
  function connect() {
    reconnect = null
    if (stopped || !online()) return
    if (!head) return refresh()
    drop()
    syncing = true
    missed = 0
    let socketSeq = seq
    try {
      ws = open(seq)
    } catch {
      retry()
      arm()
      return
    }
    arm()
    ws.onopen = () => identify(token())
    ws.onmessage = (e) => {
      let m
      try {
        m = JSON.parse(e.data)
      } catch {
        return stale()
      }
      if (m.type === 'ball') {
        if (m.seq <= seq) {
          // HTTPS won. Acknowledge the socket's progress exactly once without
          // playing the ball twice or moving the score backwards.
          if (!syncing && m.seq === seq && m.seq > socketSeq && head.seq === seq) {
            socketSeq = seq
            healthy(true)
          }
          return
        }
        if (m.seq !== seq + 1) return stale()
        seq = m.seq
        if (syncing) missed++
        if (history.at(-1)?.game !== m.game) history = []
        if (!m.commentary && m.batter) m.commentary = template(m)
        history.push(m)
        emit(m)
        // A compact socket can paint the entire card in this same message.
        // Both sides use the identical cricket rules. Any divergence triggers
        // an authoritative refresh rather than displaying an estimated score.
        if (m.score && !syncing) {
          const [runs, wickets, legal] = m.score
          const nextGame = head.game !== m.game
          const fixture = matchInfo(nextGame ? m : head)
          const score = scoreboard(history, m.innings, fixture)
          if (score.runs !== runs || score.wickets !== wickets || score.legalBalls !== legal)
            return stale()
          head = {
            ...head,
            game: m.game,
            fixture,
            teams: fixture.teams,
            startedAt: nextGame ? m.ts : head.startedAt,
            innings: m.innings,
            seq,
            scoreboard: score,
            startSeq: nextGame ? seq : head.startSeq,
            summaries: nextGame ? [] : head.summaries,
            status: 'live',
            resume_at: score.finished ? m.ts + head.speed : 0,
          }
          socketSeq = seq
          emit({ type: 'scoreboard', match: head })
          healthy(true)
        }
      } else if (m.type === 'scoreboard') {
        if (m.match.seq > seq) return stale()
        if (m.match.seq === seq) {
          const advanced = m.match.seq > socketSeq
          socketSeq = m.match.seq
          head = m.match
          emit(m)
          if (advanced || (syncing && !backingUp) || head.status === 'paused') healthy()
        }
        if (syncing && m.caughtUp !== undefined) {
          syncing = false
          emit({ type: 'connected', missed })
        }
      } else if (m.type === 'commentary' || m.type === 'innings_summary' || !syncing) {
        emit(m)
      }
    }
    ws.onclose = (e) => {
      if (e.code === 4001) {
        head = null
        history = []
        seq = 0
        request?.abort()
        request = null
      }
      if (!online()) return
      status('reconnecting')
      backingUp = true
      retry()
      refresh()
    }
    ws.onerror = stale
  }
  function identify(value) {
    if (ws?.readyState === 1 && value !== undefined)
      ws.send(JSON.stringify({ type: 'auth', token: value }))
  }
  function resume() {
    if (stopped || !online()) return
    if (!ws || Date.now() - lastProgress >= staleMs()) stale()
  }
  function stop() {
    stopped = true
    clearTimeout(watch)
    clearTimeout(reconnect)
    clearTimeout(poll)
    request?.abort()
    drop()
  }
  if (online()) connect()
  else status('offline')
  return { identify, resume, stop }
}
