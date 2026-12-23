import { useCallback, useEffect, useState } from 'react'
import type { Clock } from '../calendar/timeZones'
import { desktop } from '../desktop'
import { isNativeApp } from './useNativeNotifications'

/**
 * The Android app schedules its own notifications and needs no push, and the
 * desktop app has no push service.
 */
const pushSupported =
  !isNativeApp &&
  !desktop &&
  typeof window !== 'undefined' &&
  'serviceWorker' in navigator &&
  'PushManager' in window

const toBase64Url = (buffer: ArrayBuffer | null) =>
  buffer
    ? btoa(String.fromCharCode(...new Uint8Array(buffer)))
        .replace(/\+/g, '-')
        .replace(/\//g, '_')
        .replace(/=+$/, '')
    : ''

async function subscribe(serverUrl: string, token: string, clock: Clock) {
  await navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`)
  // Subscribing needs the worker to be active, not just registered.
  const registration = await navigator.serviceWorker.ready
  const res = await fetch(`${serverUrl}/api/push/key`)
  if (!res.ok) throw new Error(`The server answered with ${res.status}.`)
  const { publicKey } = (await res.json()) as { publicKey: string }

  let subscription = await registration.pushManager.getSubscription()
  // A subscription made for another server (or a fresh database) can't be used.
  if (
    subscription &&
    toBase64Url(subscription.options.applicationServerKey) !== publicKey
  ) {
    await subscription.unsubscribe()
    subscription = null
  }
  subscription ??= await registration.pushManager.subscribe({
    userVisibleOnly: true,
    applicationServerKey: publicKey,
  })

  const saved = await fetch(`${serverUrl}/api/push/subscribe`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    // The server works out what is due by this device's clock.
    body: JSON.stringify({ ...subscription.toJSON(), clock }),
  })
  if (!saved.ok) throw new Error(`The server answered with ${saved.status}.`)
}

/** Stops push to this browser; the server forgets it on the next alert. */
async function unsubscribe() {
  const registration = await navigator.serviceWorker.getRegistration()
  const subscription = await registration?.pushManager.getSubscription()
  await subscription?.unsubscribe()
}

/**
 * While sync is on and notifications are allowed, subscribes this browser to
 * push from the sync server, so alerts arrive even when the app is closed.
 * When sync is turned off, the subscription is dropped. Call `refresh` after
 * notification permission is given.
 */
export function usePushSubscription(
  serverUrl: string,
  token: string,
  clock: Clock,
) {
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    if (!pushSupported) return
    if (!token) {
      unsubscribe().catch(() => {})
      return
    }
    if (Notification.permission !== 'granted') return
    subscribe(serverUrl, token, clock).catch((error) =>
      console.warn('Push notifications are not available:', error),
    )
  }, [serverUrl, token, clock, attempt])

  const refresh = useCallback(() => setAttempt((n) => n + 1), [])
  return { refresh }
}
