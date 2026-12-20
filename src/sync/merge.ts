import type {
  CalendarData,
  Checklist,
  DayChecks,
  Reminder,
  SyncKind,
  TimeBlock,
} from '../calendar/types.ts'
import { isEntry } from '../calendar/shape.ts'

type Synced = Reminder | TimeBlock | Checklist | DayChecks

/** An entry as it travels to and from the sync server. */
export interface Change {
  id: string
  kind: SyncKind
  /** The entry itself, or null when it was deleted. */
  data: Synced | null
  updatedAt: number
  deleted: boolean
}

/** Where each kind of entry is kept. */
const LISTS = {
  reminder: 'reminders',
  block: 'blocks',
  checklist: 'checklists',
  checks: 'checks',
} as const

const KINDS = Object.keys(LISTS) as SyncKind[]

/** The entry with `id` and its kind, if it is here. */
function find(
  d: CalendarData,
  id: string,
): { kind: SyncKind; entry: Synced } | undefined {
  for (const kind of KINDS) {
    const entry = (d[LISTS[kind]] as Synced[]).find((x) => x.id === id)
    if (entry) return { kind, entry }
  }
}

/** When the entry with `id` last changed here, or undefined if it isn't here. */
function localTime(d: CalendarData, id: string): number | undefined {
  const found = find(d, id)
  if (found) return found.entry.updatedAt ?? 0
  return d.deleted.find((x) => x.id === id)?.updatedAt
}

/** Everything changed here since the last sync, ready to send. */
export function outgoingChanges(d: CalendarData): Change[] {
  const changes: Change[] = []
  for (const id of d.unsynced) {
    const found = find(d, id)
    const deletion = d.deleted.find((x) => x.id === id)
    if (found) {
      changes.push({
        id,
        kind: found.kind,
        data: found.entry,
        updatedAt: found.entry.updatedAt ?? 0,
        deleted: false,
      })
    } else if (deletion) {
      changes.push({
        id,
        kind: deletion.kind,
        data: null,
        updatedAt: deletion.updatedAt,
        deleted: true,
      })
    }
  }
  return changes
}

/**
 * Applies what the server sent back. `d` is the data as it is now, which may
 * include edits made while the request was on its way.
 *
 * An incoming change replaces the local entry unless the local one is newer.
 * Sent changes stop being unsynced, except ones edited again in the meantime,
 * which go out with the next sync. A local change that an incoming one
 * replaces has nothing left to send, so it stops being unsynced too. Kinds
 * this version doesn't know, from a newer app on another device, and entries
 * it couldn't show are left alone.
 */
export function applyIncoming(
  d: CalendarData,
  sent: Change[],
  incoming: Change[],
): CalendarData {
  const editedSince = new Set(
    sent.filter((c) => localTime(d, c.id) !== c.updatedAt).map((c) => c.id),
  )
  const sentIds = new Set(sent.map((c) => c.id))
  const replaced = new Set<string>()

  const next = { ...d }
  for (const c of incoming) {
    if (!(c.kind in LISTS)) continue
    const entry = c.deleted
      ? null
      : { ...c.data, id: c.id, updatedAt: c.updatedAt }
    // An entry this app couldn't show, from an app with a bug, stays out.
    if (entry && !isEntry[c.kind](entry)) continue
    const mine = localTime(d, c.id)
    if (mine !== undefined && mine > c.updatedAt) continue
    replaced.add(c.id)

    for (const kind of KINDS) {
      const key = LISTS[kind]
      next[key] = (next[key] as Synced[]).filter((x) => x.id !== c.id) as never
    }
    next.deleted = next.deleted.filter((x) => x.id !== c.id)
    if (!entry) continue
    const key = LISTS[c.kind]
    next[key] = [...(next[key] as Synced[]), entry] as never
  }

  return {
    ...next,
    unsynced: d.unsynced.filter(
      (id) => !replaced.has(id) && (!sentIds.has(id) || editedSince.has(id)),
    ),
    deleted: next.deleted.filter(
      (x) => !sentIds.has(x.id) || editedSince.has(x.id),
    ),
  }
}

/**
 * Checks what the sync server sent back. Returns the reply, or null if it
 * isn't one: an address that isn't a Quiet Calendar server can still answer
 * with JSON. Changes of kinds this version doesn't know are kept here and
 * left alone later; whether an entry itself is sound is checked as it's
 * applied.
 */
export function parseSyncReply(
  body: unknown,
): { seq: number; changes: Change[] } | null {
  if (typeof body !== 'object' || body === null) return null
  const { seq, changes } = body as Record<string, unknown>
  if (!Number.isInteger(seq) || (seq as number) < 0) return null
  if (!Array.isArray(changes)) return null
  const sound = changes.every((c) => {
    if (typeof c !== 'object' || c === null) return false
    const { id, kind, data, updatedAt, deleted } = c as Record<string, unknown>
    return (
      typeof id === 'string' &&
      typeof kind === 'string' &&
      typeof updatedAt === 'number' &&
      Number.isFinite(updatedAt) &&
      typeof deleted === 'boolean' &&
      (deleted || (typeof data === 'object' && data !== null))
    )
  })
  return sound ? { seq: seq as number, changes: changes as Change[] } : null
}

/** Marks every entry as unsynced, so connecting a device uploads all of it. */
export function markEverythingUnsynced(d: CalendarData): CalendarData {
  const ids = [
    ...KINDS.flatMap((kind) => (d[LISTS[kind]] as Synced[]).map((x) => x.id)),
    ...d.deleted.map((x) => x.id),
  ]
  return { ...d, unsynced: [...new Set([...d.unsynced, ...ids])] }
}
