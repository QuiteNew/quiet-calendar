import { Capacitor } from '@capacitor/core'
import { desktop } from './desktop'

/**
 * Starts the worker that keeps the app's files, so the installed app and the
 * page open without a network. Not while developing, where it would keep old
 * files, and not in the Android and desktop apps, which carry their files. Pages
 * on plain http from another device, such as the phone's server, can't use
 * one at all.
 */
export function keepForOffline(): void {
  if (!import.meta.env.PROD || Capacitor.isNativePlatform() || desktop) return
  if (!('serviceWorker' in navigator)) return
  navigator.serviceWorker
    .register(`${import.meta.env.BASE_URL}sw.js`)
    .catch((error) => console.warn("Couldn't keep the app for offline:", error))
}
