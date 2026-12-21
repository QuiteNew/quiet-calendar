/*
 * localStorage throws when it is full, and when the browser blocks storage
 * for the site. A throw while the app draws takes the whole page down, and
 * in a timer it stops whatever runs there, such as showing reminders. These
 * never throw.
 */

/** Saves `value` under `key`. Returns whether it was saved. */
export function saveLocally(key: string, value: string): boolean {
  try {
    localStorage.setItem(key, value)
    return true
  } catch {
    return false
  }
}

/** The value saved under `key`, or null if there is none or it can't be read. */
export function readLocally(key: string): string | null {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}
