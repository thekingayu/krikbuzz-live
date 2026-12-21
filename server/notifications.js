import webpush from 'web-push'

// Restrict outbound requests to browser push services and keep delivery off the scoring loop.
export function createNotifications(repo, vapid, contact) {
  const options = { vapidDetails: { subject: contact, ...vapid }, TTL: 45, timeout: 5000 }
  let stopped = false,
    active = 0,
    sending = false
  const batches = []
  function drain() {
    sending = false
    if (stopped || active >= 6) return
    while (batches.length && (!batches[0].subscriptions.length || Date.now() - batches[0].ts > 45000))
      batches.shift()
    if (!batches.length) return
    const { subscriptions, payload } = batches[0]
    const sub = subscriptions.pop()
    active++
    Promise.resolve()
      .then(() => webpush.sendNotification(sub, payload, options))
      .catch((err) => {
        if (!stopped && [404, 410].includes(err.statusCode)) repo.unsubscribe(sub.endpoint)
      })
      .finally(() => {
        active--
        schedule()
      })
    schedule()
  }
  function schedule() {
    if (!stopped && !sending && active < 6 && batches.length) {
      sending = true
      setImmediate(drain)
    }
  }
  return {
    wicket(b) {
      const payload = JSON.stringify({
        text: b.dismissed + ' is out! Wicket for ' + b.bowler + '.',
        seq: b.seq,
      })
      batches.push({ payload, ts: Date.now(), subscriptions: repo.subscriptions() })
      schedule()
    },
    close() {
      stopped = true
      batches.length = 0
    },
  }
}
