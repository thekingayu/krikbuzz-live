import jwt from 'jsonwebtoken'
import { fail } from './repository.js'
export function auth(repo, secret) {
  function authenticate(token) {
    if (typeof token !== 'string' || !token) return
    try {
      const claims = jwt.verify(token, secret, { algorithms: ['HS256'] })
      return repo.user(Number(claims.sub))
    } catch {
      return
    }
  }
  const session = (user) => ({
    token: jwt.sign({ sub: String(user.id) }, secret, { algorithm: 'HS256', expiresIn: '7d' }),
    user,
  })
  async function optional(req, res, next) {
    req.user = await authenticate(req.get('Authorization')?.match(/^Bearer (.+)$/i)?.[1])
    next()
  }
  return { authenticate, session, optional }
}
export function requireAuth(req, res, next) {
  if (!req.user) fail(401, 'Please log in to continue')
  next()
}
export const requireRole = (role) => (req, res, next) => {
  if (req.user?.role !== role) fail(403, 'Admin access required')
  next()
}

export function limit(max, ms) {
  const windows = new Map()
  let lastClean = 0
  return (req, res, next) => {
    const t = Date.now(),
      key = req.user?.id || req.ip
    if (t - lastClean >= ms) {
      for (const [id, list] of windows) if (list.at(-1) <= t - ms) windows.delete(id)
      lastClean = t
    }
    const times = (windows.get(key) || []).filter((x) => x > t - ms)
    if (times.length >= max) {
      res.set('Retry-After', String(Math.ceil((times[0] + ms - t) / 1000)))
      fail(429, 'Too many requests. Please try again shortly.')
    }
    windows.set(key, [...times, t])
    next()
  }
}
