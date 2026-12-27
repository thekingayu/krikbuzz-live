import { it, expect, vi } from 'vitest'
import { EventEmitter } from 'node:events'
import { ballTopic, signals } from '../server/signals.js'
import { channels } from '../shared/fixtures.js'
const flush = () => vi.advanceTimersByTimeAsync(0)

it('shares a listener, isolates league notifications and restores every subscription after loss', async () => {
  vi.useFakeTimers()
  const sessions = []
  const gateway = signals({ listenerDatabase: 'test' }, () => {
    const session = Object.assign(new EventEmitter(), {
      connect: vi.fn(async () => {}),
      query: vi.fn(async () => {}),
      end: vi.fn(async () => {}),
    })
    sessions.push(session)
    return session
  })
  try {
    const rooms = new Map(channels.map((id) => [id, vi.fn()]))
    for (const [id, fn] of rooms) gateway.watch(id, fn)
    await flush()
    expect(sessions.length).toBe(1)
    const first = sessions[0]
    expect(first.query.mock.calls[0][0].split(';')).toHaveLength(6)
    const send = (client, id) =>
      client.emit('notification', { channel: ballTopic(id), payload: id })
    for (const id of channels) send(first, id)
    for (const [id, fn] of rooms) expect(fn.mock.calls).toEqual([[], [id]])
    gateway.watch('ipl', null)
    send(first, 'ipl')
    expect(rooms.get('ipl')).toHaveBeenCalledTimes(2)
    first.emit('error', new Error('disconnected'))
    expect(gateway.listening()).toBe(false)
    await vi.advanceTimersByTimeAsync(1501)
    expect(sessions.length).toBe(2)
    expect(gateway.listening()).toBe(true)
    send(first, 'bbl')
    send(sessions[1], 'bbl')
    expect(rooms.get('bbl').mock.calls).toEqual([[], ['bbl'], [], ['bbl']])
    for (const id of channels) gateway.watch(id, null)
    await vi.advanceTimersByTimeAsync(4001)
    expect(gateway.listening()).toBe(false)
    expect(sessions[1].end).toHaveBeenCalledTimes(1)
  } finally {
    gateway.close()
    vi.useRealTimers()
  }
})
