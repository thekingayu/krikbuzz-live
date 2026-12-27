import Redis from 'ioredis'
import { randomUUID } from 'node:crypto'
import { log } from './config.js'

// PubSub contract: open(onMessage), publish(id, envelope), leads(), close().
export class InMemoryPubSub {
  async open(fn) {
    this.receive = fn
  }
  publish(id, event) {
    this.receive(id, JSON.stringify(event), event)
  }
  leads() {
    return true
  }
  async close() {}
}
export class RedisPubSub {
  constructor(url, prefix = '') {
    this.prefix = prefix
    this.pub = new Redis(url, { maxRetriesPerRequest: 1, enableOfflineQueue: false })
    this.sub = this.pub.duplicate({ enableOfflineQueue: true })
    this.token = randomUUID()
    this.expires = 0
    for (const conn of [this.pub, this.sub])
      conn.on('error', (err) => {
        this.expires = 0
        log('redis.error', { message: err.message })
      })
  }
  async open(fn) {
    this.sub.on('message', (channel, raw) =>
      fn(channel.slice(this.prefix.length + 6), raw, JSON.parse(raw)),
    )
    await this.sub.subscribe(this.prefix + 'match:' + (this.channel || 'demo'))
    await this.renew()
    this.timer = setInterval(() => this.renew(), 400)
  }
  async renew() {
    if (this.renewing) return
    this.renewing = true
    const wasLeader = this.leads()
    const t = Date.now(),
      key = this.prefix + 'krikbuzz:leader:' + (this.channel || 'demo')
    try {
      const renewed = await this.pub.eval(
        'if redis.call("get",KEYS[1])==ARGV[1] then return redis.call("pexpire",KEYS[1],1800) end return 0',
        1,
        key,
        this.token,
      )
      const acquired = renewed || (await this.pub.set(key, this.token, 'PX', 1800, 'NX'))
      this.expires = acquired ? t + 1400 : 0
      if (!wasLeader && this.leads()) this.onAcquired?.()
    } catch {
      this.expires = 0
    } finally {
      this.renewing = false
    }
  }
  leads() {
    return this.expires > Date.now()
  }
  publish(id, event) {
    this.pub
      .publish(this.prefix + 'match:' + id, JSON.stringify(event))
      .catch((err) => log('publish.error', { message: err.message }))
  }
  async close() {
    clearInterval(this.timer)
    await this.pub
      .eval(
        'if redis.call("get",KEYS[1])==ARGV[1] then return redis.call("del",KEYS[1]) end return 0',
        1,
        this.prefix + 'krikbuzz:leader',
        this.token,
      )
      .catch(() => {})
    this.pub.disconnect()
    this.sub.disconnect()
  }
}
