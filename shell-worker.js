// The production build injects a list of static resources. Never intercept API calls.
const files = __SHELL_FILES__
const scope = self.registration.scope
const prefix = 'posm-shell:' + scope + ':'
const version = prefix + '__BUILD_ID__'
const assets = new Set(files.map(file => new URL(file, scope).href))
const home = new URL('index.html', scope).href

self.addEventListener('install', event => {
  event.waitUntil(caches.open(version).then(cache =>
    cache.addAll([...assets].map(url => new Request(url, {cache:'reload'})))
  ))
})
self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys()
    await Promise.all(keys.filter(k => k.startsWith(prefix) && k !== version).map(k => caches.delete(k)))
    await self.clients.claim()
  })())
})
self.addEventListener('fetch', event => {
  const req = event.request
  if (req.method !== 'GET') return
  const url = new URL(req.url)
  url.search = ''
  url.hash = ''
  if (req.mode === 'navigate' && (url.href === home || url.href === scope)) {
    event.respondWith((async () => {
      try {
        const response = await fetch(req)
        if (response.ok) return response
        return await caches.match(home,{cacheName:version}) || response
      } catch {
        return await caches.match(home,{cacheName:version}) || Response.error()
      }
    })())
  } else if (assets.has(req.url) && req.url !== home) {
    event.respondWith(caches.match(req,{cacheName:version,ignoreVary:true}).then(hit => hit || fetch(req)))
  }
})
