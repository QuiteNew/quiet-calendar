// Shows the alerts the sync server pushes while the web app is closed.

self.addEventListener('push', (event) => {
  const alert = event.data ? event.data.json() : null
  if (!alert) return
  event.waitUntil(
    self.clients
      .matchAll({ type: 'window', includeUncontrolled: true })
      .then((windows) => {
        // An open, visible app shows the alert itself, with its banner.
        if (windows.some((w) => w.visibilityState === 'visible')) return
        return self.registration.showNotification(alert.title, {
          body: alert.body,
          // The same tag the app uses, so one alert never shows twice.
          tag: alert.tag,
          icon: '/favicon.svg',
        })
      }),
  )
})

// Clicking a notification brings the app forward, or opens it.
self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  event.waitUntil(
    self.clients
      .matchAll({ type: 'window', includeUncontrolled: true })
      .then((windows) =>
        windows.length > 0 ? windows[0].focus() : self.clients.openWindow('/'),
      ),
  )
})
