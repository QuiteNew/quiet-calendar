import { Capacitor } from '@capacitor/core'
import { Preferences } from '@capacitor/preferences'
import { readLocally, saveLocally } from './localSave'

/**
 * In the Android app, the calendar and the settings also go to the app's own
 * storage, which Android keeps until the app is uninstalled or its data is
 * cleared. The WebView's storage can be lost on its own, for example when the
 * WebView is reset or updated, so this copy brings the calendar back.
 */
const native = Capacitor.isNativePlatform()

/**
 * Settings kept in localStorage and put back there. The calendar's copy is
 * read by the calendar's own storage instead, as it lives in IndexedDB.
 */
const KEPT_KEYS = [
  'quiet-calendar:sync',
  'quiet-calendar:palette',
  'quiet-calendar:theme',
  'quiet-calendar:week-start',
  'quiet-calendar:week-numbers',
  'quiet-calendar:time-zone',
  'quiet-calendar:home-zone',
]

/** Saves a second copy of `value` in the app's own storage, on Android only. */
export function keepNativeCopy(key: string, value: string): void {
  if (!native) return
  Preferences.set({ key, value }).catch((error) =>
    console.warn(`Couldn't keep a copy of ${key}:`, error),
  )
}

/** The copy kept under `key` in the app's own storage, on Android only. */
export async function nativeCopyOf(key: string): Promise<string | null> {
  if (!native) return null
  return (await Preferences.get({ key })).value
}

/** Puts back settings the WebView lost. Call before the app starts. */
export async function restoreNativeCopies(): Promise<void> {
  if (!native) return
  for (const key of KEPT_KEYS) {
    if (readLocally(key) !== null) continue
    const value = await nativeCopyOf(key)
    if (value !== null) saveLocally(key, value)
  }
}
