import { log } from './config.js'
export function simulator(repo, bus, ai, push, channel = 'demo') {
  let stopped = false,
    timer
  const emit = (e) => bus.publish(channel, e)
  function step(random) {
    if (!bus.leads() || stopped) return
    const result = repo.tick(random)
    if (!result) return
    const { b, match, overStart, results, summary, line } = result
    if (overStart) emit({ type: 'over_start', game: b.game, innings: b.innings, over: b.over })
    const score = match.scoreboard
    emit({ type: 'ball', ...b, score: [score.runs, score.wickets, score.legalBalls] })
    emit({ type: 'commentary', seq: b.seq, text: line })
    emit({ type: 'scoreboard', match, delivery: true })
    ai.enqueue(async () => {
      const text = await ai.commentary(b)
      if (stopped || !text) return
      repo.comment(channel, b.seq, text)
      emit({ type: 'commentary', seq: b.seq, text, generated: true })
    })
    if (b.wicket) {
      emit({ type: 'wicket', seq: b.seq, dismissed: b.dismissed, bowler: b.bowler })
      setImmediate(() => {
        if (!stopped) push(b)
      })
    }
    if (results.length) {
      for (const p of results) emit({ type: 'prediction_result', ...p })
      emit({ type: 'leaderboard', rows: repo.leaderboard(channel) })
    }
    if (summary) {
      const send = (highlights) =>
        emit({ type: 'innings_summary', game: b.game, innings: b.innings, highlights })
      send(summary)
      ai.enqueue(async () => {
        const final = await ai.summary(summary)
        if (stopped || !final) return
        repo.saveSummary(match, final)
        send(final)
      })
    }
    return result
  }
  function schedule(anchor = Date.now()) {
    clearTimeout(timer)
    if (stopped) return
    const state = repo.match()
    const deadline =
      state.resume_at && state.status === 'live' ? state.resume_at : anchor + state.speed
    const delay = Math.max(1, Math.min(state.speed, deadline - Date.now()))
    timer = setTimeout(() => {
      const started = Date.now()
      try {
        step()
      } catch (e) {
        log('simulator.error', { message: e.message })
      }
      schedule(started)
    }, delay)
  }
  return {
    step,
    schedule,
    stop() {
      stopped = true
      clearTimeout(timer)
    },
  }
}
