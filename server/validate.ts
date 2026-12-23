import type { PushSubscriptionData } from './push.ts'
import { isEntry } from '../src/calendar/shape.ts'
import { zoneFormat, type Clock } from '../src/calendar/timeZones.ts'
import type { SyncKind } from '../src/calendar/types.ts'
import type { Change } from './store.ts'

export const MAX_CHANGES = 1000
/**
 * The latest time a date can hold, in ms. A change time past it, such as
 * 1e300, can't be a real one and would win over every later change.
 */
export const LATEST_TIME = 8.64e15

const KINDS = ['reminder', 'block', 'checklist', 'checks']

/**
 * Checks a sync request body. Returns the parsed request or an error message.
 * An entry the apps couldn't show, sent by an app with a bug, is left out of
 * it, so the rest of the request still syncs and other devices never get it.
 */
export function parseSyncRequest(
  body: unknown,
): { since: number; changes: Change[] } | string {
  if (typeof body !== 'object' || body === null)
    return 'Expected a JSON object.'
  const { since, changes } = body as Record<string, unknown>
  if (!Number.isInteger(since) || (since as number) < 0) {
    return '"since" must be a whole number of 0 or more.'
  }
  if (!Array.isArray(changes)) return '"changes" must be a list.'
  if (changes.length > MAX_CHANGES) {
    return `Send at most ${MAX_CHANGES} changes at a time.`
  }
  for (const c of changes) {
    const problem = checkChange(c)
    if (problem) return problem
  }
  return {
    since: since as number,
    changes: (changes as Change[]).filter(
      (c) =>
        c.deleted ||
        isEntry[c.kind as SyncKind]({ ...(c.data as object), id: c.id }),
    ),
  }
}

function checkChange(c: unknown): string | null {
  if (typeof c !== 'object' || c === null)
    return 'Each change must be an object.'
  const { id, kind, data, updatedAt, deleted } = c as Record<string, unknown>
  if (typeof id !== 'string' || id.length === 0 || id.length > 100) {
    return 'Each change needs an "id" of 1 to 100 characters.'
  }
  if (!KINDS.includes(kind as string)) {
    return '"kind" must be "reminder", "block", "checklist" or "checks".'
  }
  if (
    typeof updatedAt !== 'number' ||
    !(updatedAt >= 0 && updatedAt <= LATEST_TIME)
  ) {
    return '"updatedAt" must be a time in ms.'
  }
  if (typeof deleted !== 'boolean') return '"deleted" must be true or false.'
  if (!deleted && (typeof data !== 'object' || data === null)) {
    return '"data" must be an object unless the entry was deleted.'
  }
  return null
}

const BASE64URL = /^[A-Za-z0-9_-]+$/

/**
 * Checks a push subscription as the browser's PushSubscription.toJSON() gives
 * it. Returns the parts the server keeps, or an error message.
 */
export function parsePushSubscription(
  body: unknown,
): PushSubscriptionData | string {
  if (typeof body !== 'object' || body === null)
    return 'Expected a JSON object.'
  const { endpoint, keys } = body as Record<string, unknown>
  if (typeof endpoint !== 'string' || endpoint.length > 1000) {
    return '"endpoint" must be an address.'
  }
  try {
    if (new URL(endpoint).protocol !== 'https:') {
      return '"endpoint" must be an https address.'
    }
  } catch {
    return '"endpoint" must be an address.'
  }
  const { p256dh, auth } = (keys ?? {}) as Record<string, unknown>
  for (const key of [p256dh, auth]) {
    if (typeof key !== 'string' || key.length > 200 || !BASE64URL.test(key)) {
      return '"keys" must hold "p256dh" and "auth" in base64url.'
    }
  }
  const clock = readClock((body as Record<string, unknown>).clock)
  return {
    endpoint,
    p256dh: p256dh as string,
    auth: auth as string,
    ...(clock ? { clock } : {}),
  }
}

/** The device's clock, or undefined from apps that don't send it. */
export function readClock(v: unknown): Clock | undefined {
  if (typeof v !== 'object' || v === null) return undefined
  const { zone, keep, home } = v as Record<string, unknown>
  const isZone = (x: unknown): x is string =>
    typeof x === 'string' && x.length <= 64 && zoneFormat(x) !== null
  if (!isZone(zone) || !isZone(home) || typeof keep !== 'boolean') {
    return undefined
  }
  return { zone, keep, home }
}
