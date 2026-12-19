import { Capacitor } from '@capacitor/core'
import { Preferences } from '@capacitor/preferences'

/**
 * In the Android app, everything saved in localStorage also goes to the app's
 * own storage, which Android keeps until the app is uninstalled or its data is
 * cleared. The WebView's storage can be lost on its own, for example when the
 * WebView is reset or updated, so this copy brings the calendar back.
 */
const native = Capacitor.isNativePlatform()

/** Keys whose values are worth keeping: the calendar and the settings. */
const KEPT_KEYS = [
  'quiet-calendar:v1',
  'quiet-calendar:sync',
  'quiet-calendar:palette',
  'quiet-calendar:theme',
  'quiet-calendar:week-start',
]

/** Saves a second copy of `value` in the app's own storage, on Android only. */
export function keepNativeCopy(key: string, value: string): void {
  if (!native) return
  Preferences.set({ key, value }).catch((error) =>
    console.warn(`Couldn't keep a copy of ${key}:`, error),
  )
}

/** Puts back anything the WebView lost. Call before the app starts. */
export async function restoreNativeCopies(): Promise<void> {
  if (!native) return
  for (const key of KEPT_KEYS) {
    if (localStorage.getItem(key) !== null) continue
    const { value } = await Preferences.get({ key })
    if (value !== null) localStorage.setItem(key, value)
  }
}
