// Polls share one read. If that connection stalls, allow one additional
// in-flight read from the same committed cursor. The database may legitimately
// skip IDs after a rollback, so every read is ordered and exclusive.
export function journalReader(read, deliver, stopped, now = () => performance.now()) {
  const pending = new Map()
  let dirty = false
  function drain(urgent = false) {
    if (stopped()) return Promise.resolve()
    const at = now()
    const inFlight = [...pending.keys()].at(-1)
    if (inFlight && (pending.size >= 2 || at - pending.get(inFlight) < 180)) {
      if (urgent) dirty = true
      return inFlight
    }
    const work = (async () => {
      do {
        dirty = false
        const batches = await read()
        if (stopped()) return
        for (const batch of batches) deliver(batch)
        if (batches.length === 128) dirty = true
      } while (dirty)
    })().finally(() => pending.delete(work))
    pending.set(work, at)
    return work
  }
  return drain
}
