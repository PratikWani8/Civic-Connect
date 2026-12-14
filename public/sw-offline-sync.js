/* eslint-disable no-undef */
// Background sync and legacy cache cleanup imported by the Workbox PWA service worker (/sw.js)
const LEGACY_CACHE_PREFIXES = ['civic-connect-app-', 'civic-connect-runtime-']

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((key) => LEGACY_CACHE_PREFIXES.some((prefix) => key.startsWith(prefix)))
          .map((key) => caches.delete(key))
      )
    )
  )
})

self.addEventListener('sync', (event) => {
  if (event.tag === 'civic-connect-offline-complaints') {
    event.waitUntil(
      self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clients) => {
        for (const client of clients) {
          client.postMessage({
            type: 'CIVIC_OFFLINE_SYNC',
            tag: event.tag,
          })
        }
      })
    )
  }
})
