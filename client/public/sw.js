const version = 'krikbuzz-v11'
self.addEventListener('install', (e) =>
  e.waitUntil(
    (async () => {
      const cache = await caches.open(version)
      const response = await fetch('/', { cache: 'reload' })
      const html = await response.clone().text()
      const assets = [...html.matchAll(/(?:src|href)="(\/assets\/[^"]+)"/g)].map((m) => m[1])
      await cache.addAll([
        ...assets,
        '/stadium.webp',
        '/teams.webp',
        '/players.webp',
        '/ball.svg',
        '/icon-192.png',
        '/icon-512.png',
        '/install-qr.png',
        '/manifest.webmanifest',
      ])
      await cache.put('/', response)
      await self.skipWaiting()
    })(),
  ),
)
self.addEventListener('activate', (e) =>
  e.waitUntil(
    (async () => {
      for (const k of await caches.keys())
        if (k.startsWith('krikbuzz-') && k !== version) await caches.delete(k)
      await self.clients.claim()
    })(),
  ),
)
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url)
  if (
    e.request.method !== 'GET' ||
    url.origin !== self.location.origin ||
    url.pathname.startsWith('/api/')
  )
    return
  e.respondWith(
    (async () => {
      const cache = await caches.open(version)
      if (e.request.mode !== 'navigate') {
        const hit = await cache.match(e.request)
        if (hit) return hit
      }
      try {
        const response = await fetch(e.request)
        if (response.ok && e.request.mode !== 'navigate')
          await cache.put(e.request, response.clone())
        if (response.ok && e.request.mode === 'navigate') {
          const html = await response.clone().text()
          const assets = [...html.matchAll(/(?:src|href)="(\/assets\/[^"]+)"/g)].map((m) => m[1])
          const missing = []
          for (const asset of assets) if (!(await cache.match(asset))) missing.push(asset)
          if (missing.length) await cache.addAll(missing)
          await cache.put(url.pathname, response.clone())
        }
        return response
      } catch {
        return (
          (await cache.match(url.pathname)) ||
          (e.request.mode === 'navigate' && (await cache.match('/'))) ||
          Response.error()
        )
      }
    })(),
  )
})
self.addEventListener('push', (e) => {
  const data = e.data.json()
  e.waitUntil(
    self.registration.showNotification('Wicket! · Krikbuzz Live', {
      body: data.text,
      icon: '/icon-192.png',
      tag: 'wicket-' + (data.matchId ? data.matchId + '-' : '') + data.seq,
      data: { id: data.matchId },
    }),
  )
})
self.addEventListener('notificationclick', (e) => {
  e.notification.close()
  e.waitUntil(
    clients.matchAll({ type: 'window' }).then((list) => {
      const id = e.notification.data?.id
      const tab = id ? list.find((w) => new URL(w.url).searchParams.get('match') === id) : list[0]
      return tab?.focus() || clients.openWindow(id ? '/live?match=' + encodeURIComponent(id) : '/')
    }),
  )
})
