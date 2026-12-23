import { expect, it, vi } from 'vitest'
import { journalReader } from '../server/journal.js'

it('keeps distributing events while an older connection is stalled and bounds in-flight reads', async () => {
  let ms = 0,
    cursor = 0
  const finish = []
  const read = vi.fn(() => new Promise((resolve) => finish.push(resolve)))
  const seen = []
  const drain = journalReader(
    read,
    ({ id }) => {
      if (id <= cursor) return
      cursor = id
      seen.push(id)
    },
    () => false,
    () => ms,
  )
  const stalled = drain()
  ms = 150
  expect(drain()).toBe(stalled)
  ms = 300
  const backup = drain()
  ms = 600
  expect(drain()).toBe(backup)
  expect(read).toHaveBeenCalledTimes(2)
  finish[1]([{ id: 1 }, { id: 3 }])
  await backup
  expect(seen).toEqual([1, 3])
  const next = drain()
  finish[2]([{ id: 4 }])
  await next
  finish[0]([{ id: 1 }])
  await stalled
  expect(seen).toEqual([1, 3, 4])
})

it('does not lose a wake-up during a read and suppresses delivery after shutdown', async () => {
  let stopped = false
  const deliver = vi.fn()
  const read = vi
    .fn()
    .mockResolvedValueOnce([])
    .mockResolvedValue([{ id: 2 }])
  const drain = journalReader(read, deliver, () => stopped)
  const first = drain()
  await drain(true)
  await first
  expect(read).toHaveBeenCalledTimes(2)
  expect(deliver).toHaveBeenCalledTimes(1)
  const last = drain()
  stopped = true
  await last
  expect(deliver).toHaveBeenCalledTimes(1)
})
