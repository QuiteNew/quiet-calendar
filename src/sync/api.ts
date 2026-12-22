import { Capacitor } from '@capacitor/core'
import { desktop } from '../desktop'
import { readLocally, saveLocally } from '../localSave'
import { keepNativeCopy } from '../nativeCopy'
import { parseSyncReply, type Change, type SyncReply } from './merge'

export const SETTINGS_KEY = 'quiet-calendar:sync'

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
  /** Which server `seq` counts on, as it said itself. */
  serverId?: string
}

export function loadSyncSettings(): SyncSettings {
  try {
    const parsed = JSON.parse(readLocally(SETTINGS_KEY) ?? '{}')
    return {
      token: typeof parsed.token === 'string' ? parsed.token : '',
      serverUrl: typeof parsed.serverUrl === 'string' ? parsed.serverUrl : '',
      seq: Number.isInteger(parsed.seq) ? parsed.seq : 0,
      lastSyncedAt:
        typeof parsed.lastSyncedAt === 'number'
          ? parsed.lastSyncedAt
          : undefined,
      serverId:
        typeof parsed.serverId === 'string' ? parsed.serverId : undefined,
    }
  } catch {
    return { token: '', serverUrl: '', seq: 0 }
  }
}

export function saveSyncSettings(settings: SyncSettings): void {
  const json = JSON.stringify(settings)
  saveLocally(SETTINGS_KEY, json)
  keepNativeCopy(SETTINGS_KEY, json)
}

/** True in the installed apps, whose page isn't served by the sync server. */
export const needsServerUrl = Capacitor.isNativePlatform() || !!desktop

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

/**
 * How long a sync may take. A server that stops answering mid-request, such
 * as a phone that went to sleep, would otherwise hold up every sync after it.
 */
const TIMEOUT_MS = 20_000

/** `work`, or a SyncError if it takes longer than TIMEOUT_MS. */
function inTime<T>(work: Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined
  const late = new Promise<never>((_, reject) => {
    timer = setTimeout(
      () => reject(new SyncError("The sync server didn't answer in time.")),
      TIMEOUT_MS,
    )
  })
  return Promise.race([work, late]).finally(() => clearTimeout(timer))
}

/**
 * Sends local changes and returns what changed on the server since `since`,
 * or the first part of it when that's a lot.
 */
export function postSync(
  serverUrl: string,
  token: string,
  since: number,
  changes: Change[],
): Promise<SyncReply> {
  return inTime(request(serverUrl, token, since, changes))
}

async function request(
  serverUrl: string,
  token: string,
  since: number,
  changes: Change[],
): Promise<SyncReply> {
  const body = JSON.stringify({ since, changes })
  let res: Response
  try {
    if (desktop) {
      const answer = await desktop.sync(serverUrl, token, body)
      res = new Response(answer.body, { status: answer.status })
    } else {
      res = await fetch(`${serverUrl}/api/sync`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body,
      })
    }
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
    const body = await res.json().catch(() => null)
    throw new SyncError(
      typeof body?.error === 'string'
        ? body.error
        : `The server answered with ${res.status}.`,
    )
  }
  const reply = parseSyncReply(await res.json().catch(() => null))
  if (!reply) {
    throw new SyncError("That address doesn't answer like a sync server.")
  }
  return reply
}
