// Keeps the app's own files so it opens without a network, and shows the
// alerts the sync server pushes while the web app is closed.

const CACHE = 'quiet-calendar-app'
/** Files that make up the app besides the built ones, which change names. */
const SHELL = [
  '/',
  '/manifest.webmanifest',
  '/favicon.svg',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
  '/icons/maskable-512.png',
  '/icons/apple-touch-icon.png',
]
/** How long to wait for the page before opening the copy kept here. */
const PAGE_TIMEOUT_MS = 3000
/** How long the server may take to note what was pressed. */
const NOTE_TIMEOUT_MS = 10_000

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll(SHELL))
      .then(() => self.skipWaiting()),
  )
})

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim())
})

self.addEventListener('fetch', (event) => {
  const { request } = event
  const url = new URL(request.url)
  // Sync and push go to the server as they are; so does anything elsewhere.
  if (request.method !== 'GET' || url.origin !== self.location.origin) return
  if (url.pathname.startsWith('/api/')) return

  if (request.mode === 'navigate') {
    event.respondWith(page(event))
  } else if (url.pathname.startsWith('/assets/')) {
    event.respondWith(builtFile(request))
  } else {
    event.respondWith(otherFile(event))
  }
})

/**
 * The page from the network, so a new version shows at once, or the copy
 * kept here when there is no network or it takes too long. Every page
 * address is the same app, so they all share one copy.
 */
async function page(event) {
  const fresh = fetch(event.request)
  // Keeping a copy must never hold up or change what is shown.
  event.waitUntil(
    fresh.then((r) => (r.ok ? keepPage(r.clone()) : null)).catch(() => {}),
  )
  const late = new Promise((resolve) =>
    setTimeout(resolve, PAGE_TIMEOUT_MS, null),
  )
  const kept = async () => (await caches.open(CACHE)).match('/')
  try {
    const response = await Promise.race([fresh, late])
    if (response) return response
    return (await kept()) ?? (await fresh)
  } catch {
    const copy = await kept()
    if (copy) return copy
    throw new Error('Offline and nothing kept yet.')
  }
}

/** Keeps the page and drops built files it no longer loads. */
async function keepPage(response) {
  try {
    const cache = await caches.open(CACHE)
    const html = await response.clone().text()
    await cache.put('/', response)
    await dropUnused(cache, html)
  } catch {
    // Another copy was being kept at the same moment; the next visit keeps it.
  }
}

/** Built files have their contents' hash in their name, so a copy never ages. */
async function builtFile(request) {
  const cache = await caches.open(CACHE)
  const copy = await cache.match(request)
  if (copy) return copy
  const response = await fetch(request)
  if (response.ok) await cache.put(request, response.clone()).catch(() => {})
  return response
}

/** Icons and the like: the copy kept here at once, refreshed for next time. */
async function otherFile(event) {
  const fresh = fetch(event.request).catch(() => null)
  // Cloned straight away, before the page may read the response.
  const toKeep = fresh.then((response) =>
    response?.ok ? response.clone() : null,
  )
  event.waitUntil(
    toKeep.then(async (copy) => {
      if (!copy) return
      const cache = await caches.open(CACHE)
      await cache.put(event.request, copy).catch(() => {})
    }),
  )
  const copy = await (await caches.open(CACHE)).match(event.request)
  return copy ?? (await fresh) ?? Response.error()
}

/**
 * Removes built files left by older versions: ones the page doesn't load,
 * either itself or through the scripts it loads, which fetch some of their
 * parts only when needed.
 */
async function dropUnused(cache, html) {
  const names = (text) => text.match(/[\w.-]+\.(?:js|css)\b/g) ?? []
  const used = new Set(names(html))
  for (const name of [...used]) {
    if (!name.endsWith('.js')) continue
    const script = await cache.match(`/assets/${name}`)
    // A new version's script isn't kept yet: tidy up on a later visit.
    if (!script) return
    for (const part of names(await script.text())) used.add(part)
  }
  for (const request of await cache.keys()) {
    const path = new URL(request.url).pathname
    if (path.startsWith('/assets/') && !used.has(path.slice(8))) {
      await cache.delete(request)
    }
  }
}

self.addEventListener('push', (event) => {
  const alert = event.data ? event.data.json() : null
  if (!alert) return
  event.waitUntil(
    self.clients
      .matchAll({ type: 'window', includeUncontrolled: true })
      .then(async (windows) => {
        // An open, visible app shows the alert itself, with its banner.
        if (windows.some((w) => w.visibilityState === 'visible')) return
        const { minutes, button } = await snoozeLength()
        return self.registration.showNotification(alert.title, {
          body: alert.body,
          // The same tag the app uses, so one alert never shows twice.
          tag: alert.tag,
          icon: '/favicon.svg',
          // As the page shows them; see src/notifications/showAlert.ts.
          actions: [
            ...(alert.habit
              ? [{ action: 'note', title: alert.habit.button }]
              : []),
            ...(alert.snooze ? [{ action: 'snooze', title: button }] : []),
          ],
          data: { habit: alert.habit, line: alert.line, minutes, pushed: true },
        })
      }),
  )
})

/** How long Snooze takes, as last picked; see snoozeInWorker.ts. */
async function snoozeLength() {
  try {
    const kept = await (await caches.open(CACHE)).match('/snooze')
    if (kept) return await kept.json()
  } catch {
    // The usual ten minutes then.
  }
  return { minutes: 10, button: 'Snooze 10 minutes' }
}

// Clicking a notification brings the app forward, or opens it, for the line
// about a day right where that is written. Its buttons note a habit or put the
// alert off, and leave everything where it is.
self.addEventListener('notificationclick', (event) => {
  const { notification, action } = event
  notification.close()
  const { habit, line, minutes, pushed } = notification.data ?? {}
  if (action === 'note') {
    const { id, day } = habit
    const address = { habit: id, day }
    event.waitUntil(answer({ habit: { id, day } }, address, pushed))
  } else if (action === 'snooze') {
    const key = notification.tag
    const address = { snooze: key, minutes }
    event.waitUntil(answer({ snooze: { key, minutes } }, address, pushed))
  } else event.waitUntil(openApp(line))
})

const appWindows = () =>
  self.clients.matchAll({ type: 'window', includeUncontrolled: true })

async function openApp(line) {
  const [open] = await appWindows()
  if (!open) return self.clients.openWindow(line ? `/#line=${line}` : '/')
  if (line) open.postMessage({ line })
  return open.focus()
}

/**
 * Has what was pressed done: by the server for a reminder it pushed, or else by
 * a page of the app that is open. Without either it takes opening the app, which
 * is told in its address.
 */
async function answer(pressed, address, pushed) {
  if (pushed && (await doneOnServer(pressed))) return
  const [open] = await appWindows()
  if (open) return open.postMessage(pressed)
  await self.clients.openWindow(`/#${new URLSearchParams(address)}`)
}

/** Whether the server did it. It knows this browser by its subscription. */
async function doneOnServer(pressed) {
  try {
    const subscription = await self.registration.pushManager.getSubscription()
    const { endpoint, keys } = subscription.toJSON()
    const res = await fetch('/api/push/note', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ endpoint, auth: keys.auth, ...pressed }),
      signal: AbortSignal.timeout(NOTE_TIMEOUT_MS),
    })
    return (await res.json()).ok === true
  } catch {
    // Offline, no longer subscribed, or the server is at another address.
    return false
  }
}
