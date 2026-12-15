import { Capacitor } from '@capacitor/core'
import { keepNativeCopy } from '../nativeCopy'
import type { Change } from './merge'

const SETTINGS_KEY = 'quiet-calendar:sync'

export interface SyncSettings {
  /** The secret the server was started with. Empty means sync is off. */
  token: string
  /**
   * The server's address, such as https://calendar.example.com. Empty means
   * the server that serves this page.
   */
  serverUrl: string
  /** The server's change number this device has caught up to. */
  seq: number
  /** When the last sync finished, in ms. */
  lastSyncedAt?: number
}

export function loadSyncSettings(): SyncSettings {
  try {
    const parsed = JSON.parse(localStorage.getItem(SETTINGS_KEY) ?? '{}')
    return {
      token: typeof parsed.token === 'string' ? parsed.token : '',
      serverUrl: typeof parsed.serverUrl === 'string' ? parsed.serverUrl : '',
      seq: Number.isInteger(parsed.seq) ? parsed.seq : 0,
      lastSyncedAt:
        typeof parsed.lastSyncedAt === 'number'
          ? parsed.lastSyncedAt
          : undefined,
    }
  } catch {
    return { token: '', serverUrl: '', seq: 0 }
  }
}

export function saveSyncSettings(settings: SyncSettings): void {
  const json = JSON.stringify(settings)
  localStorage.setItem(SETTINGS_KEY, json)
  keepNativeCopy(SETTINGS_KEY, json)
}

/** True in the Android app, where the page isn't served by the sync server. */
export const needsServerUrl = Capacitor.isNativePlatform()

/**
 * Turns what was typed into a server address without a trailing slash, adding
 * https:// when no scheme was given. Returns null if it isn't a usable address.
 */
export function cleanServerUrl(input: string): string | null {
  const text = input.trim()
  if (!text) return ''
  if (/\s/.test(text)) return null
  try {
    const url = new URL(/^https?:\/\//i.test(text) ? text : `https://${text}`)
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return null
    if (!url.hostname || url.hostname.includes('%')) return null
    return url.origin + url.pathname.replace(/\/+$/, '')
  } catch {
    return null
  }
}

/** Thrown when a sync fails, with a message that can be shown as it is. */
export class SyncError extends Error {}

/** Sends local changes and returns everything changed on the server since `since`. */
export async function postSync(
  serverUrl: string,
  token: string,
  since: number,
  changes: Change[],
): Promise<{ seq: number; changes: Change[] }> {
  let res: Response
  try {
    res = await fetch(`${serverUrl}/api/sync`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ since, changes }),
    })
  } catch {
    throw new SyncError("Can't reach the sync server.")
  }
  // A proxy in front of a server that is down answers with one of these.
  if (res.status === 502 || res.status === 503 || res.status === 504) {
    throw new SyncError("Can't reach the sync server.")
  }
  if (res.status === 401) {
    throw new SyncError("The server didn't accept this token.")
  }
  if (!res.ok) {
    const body = await res.json().catch(() => ({}))
    throw new SyncError(body.error ?? `The server answered with ${res.status}.`)
  }
  return res.json()
}
