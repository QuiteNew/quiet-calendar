import type { Change } from './merge'

const SETTINGS_KEY = 'quiet-calendar:sync'

export interface SyncSettings {
  /** The secret the server was started with. Empty means sync is off. */
  token: string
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
      seq: Number.isInteger(parsed.seq) ? parsed.seq : 0,
      lastSyncedAt:
        typeof parsed.lastSyncedAt === 'number'
          ? parsed.lastSyncedAt
          : undefined,
    }
  } catch {
    return { token: '', seq: 0 }
  }
}

export function saveSyncSettings(settings: SyncSettings): void {
  localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings))
}

/** Thrown when a sync fails, with a message that can be shown as it is. */
export class SyncError extends Error {}

/** Sends local changes and returns everything changed on the server since `since`. */
export async function postSync(
  token: string,
  since: number,
  changes: Change[],
): Promise<{ seq: number; changes: Change[] }> {
  let res: Response
  try {
    res = await fetch('/api/sync', {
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
