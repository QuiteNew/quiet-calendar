import type {
  CalendarData,
  Checklist,
  DayChecks,
  Deletion,
  Reminder,
  SyncKind,
  TimeBlock,
} from '../calendar/types.ts'
import { isEntry } from '../calendar/shape.ts'
import { stampAfter } from '../calendar/stamp.ts'
import { mergeChecks, sameTicks, stamped } from '../checklists/mergeChecks.ts'
import { mergeLists, sameList, stampedList } from '../checklists/mergeLists.ts'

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

/**
 * The entries here by id, with their kind, and the deletions by id. Built
 * once per sync: searching every list for each change took seconds once a
 * calendar held years of entries. Where an id is in two places, the first
 * one counts, as a search would find it.
 */
function indexOf(d: CalendarData) {
  const entries = new Map<string, { kind: SyncKind; entry: Synced }>()
  for (const kind of KINDS) {
    for (const entry of d[LISTS[kind]] as Synced[]) {
      if (!entries.has(entry.id)) entries.set(entry.id, { kind, entry })
    }
  }
  const deletions = new Map<string, Deletion>()
  for (const x of d.deleted) if (!deletions.has(x.id)) deletions.set(x.id, x)
  /** When the entry with `id` last changed here, or undefined if it isn't here. */
  const localTime = (id: string): number | undefined => {
    const found = entries.get(id)
    if (found) return found.entry.updatedAt ?? 0
    return deletions.get(id)?.updatedAt
  }
  return { entries, deletions, localTime }
}

/** Everything changed here since the last sync, ready to send. */
export function outgoingChanges(d: CalendarData): Change[] {
  const { entries, deletions } = indexOf(d)
  const changes: Change[] = []
  for (const id of d.unsynced) {
    const found = entries.get(id)
    const deletion = deletions.get(id)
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
 * A number that changes when what waits to be sent does: an entry added to
 * it, taken from it or edited again. How many wait isn't enough, as another
 * edit of an entry already waiting leaves that the same.
 */
export function waitingMark(d: CalendarData): number {
  let mark = d.unsynced.length
  if (mark === 0) return 0
  for (const { updatedAt } of outgoingChanges(d)) {
    mark = (mark * 31 + updatedAt) % 1_000_000_007
  }
  // Never the 0 that stands for nothing waiting.
  return mark + 1
}

/*
 * The servers take at most 1 MB and 1000 changes per request. Batches stay
 * well under both; going by count alone, a few hundred entries with long
 * notes made every request too large, and nothing synced again.
 */
const BATCH_BYTES = 512 * 1024
const BATCH_COUNT = 500
/** A change larger than this can't be sent even on its own. */
export const MAX_CHANGE_BYTES = 1024 * 1024 - 1024

const encoder = new TextEncoder()
const sizeOf = (c: Change) => encoder.encode(JSON.stringify(c)).length

/**
 * The changes to send next, in order, as many as one request carries, and
 * whether more are left after them. A change too large to send at all stays
 * unsynced and is returned in `tooLarge`, so the rest still go.
 */
export function nextBatch(changes: Change[]): {
  batch: Change[]
  tooLarge: Change[]
  more: boolean
} {
  const batch: Change[] = []
  const tooLarge: Change[] = []
  let bytes = 0
  for (const change of changes) {
    const size = sizeOf(change)
    if (size > MAX_CHANGE_BYTES) {
      tooLarge.push(change)
      continue
    }
    const full =
      batch.length === BATCH_COUNT ||
      (batch.length > 0 && bytes + size > BATCH_BYTES)
    if (full) return { batch, tooLarge, more: true }
    batch.push(change)
    bytes += size + 1
  }
  return { batch, tooLarge, more: false }
}

/**
 * The version of an entry here and the one from the server put together, for
 * the kinds that can be; whether that says the same as each of them; and the
 * same with a change time of its own, to send.
 */
function joinOf(kind: SyncKind, here: Synced, there: Synced) {
  if (kind === 'checks') {
    const [a, b] = [here as DayChecks, there as DayChecks]
    const both = mergeChecks(a, b)
    return {
      sameAsHere: sameTicks(both, a),
      sameAsThere: sameTicks(both, b),
      // What the server has, with what is known here of when.
      asThere: { ...both, done: b.done },
      toSend: (at: number) => stamped(both, at),
    }
  }
  if (kind === 'checklist') {
    const [a, b] = [here as Checklist, there as Checklist]
    const both = mergeLists(a, b)
    return {
      sameAsHere: sameList(both, a),
      sameAsThere: sameList(both, b),
      asThere: both,
      toSend: (at: number) => stampedList(both, at),
    }
  }
  return null
}

/**
 * Applies what the server sent back. `d` is the data as it is now, which may
 * include edits made while the request was on its way.
 *
 * An incoming change replaces the local entry unless the local one is newer.
 * Sent changes stop being unsynced, except ones edited again in the meantime,
 * which go out with the next sync. A local change that an incoming one
 * replaces has nothing left to send, so it stops being unsynced too. A
 * checklist and a day's ticks are put together with the ones here instead,
 * item by item, and go out again when that isn't what the server has. Kinds
 * this version doesn't know, from a newer app on another device, and entries
 * it couldn't show are left alone.
 */
export function applyIncoming(
  d: CalendarData,
  sent: Change[],
  incoming: Change[],
  now = Date.now(),
): CalendarData {
  const { entries, localTime } = indexOf(d)
  const editedSince = new Set(
    sent.filter((c) => localTime(c.id) !== c.updatedAt).map((c) => c.id),
  )
  const sentIds = new Set(sent.map((c) => c.id))
  const replaced = new Set<string>()
  /** Entries here and there that were put together, to be sent. */
  const joined = new Set<string>()
  // What each replaced id ends up as, in the order last replaced: a replaced
  // entry leaves its place and goes to the end of its list.
  const arrived = new Map<string, { kind: SyncKind; entry: Synced | null }>()

  for (const c of incoming) {
    if (!(c.kind in LISTS)) continue
    const entry = c.deleted
      ? null
      : ({ ...c.data, id: c.id, updatedAt: c.updatedAt } as Synced)
    // An entry this app couldn't show, from an app with a bug, stays out.
    if (entry && !isEntry[c.kind](entry)) continue
    let taken = entry
    const mine = localTime(c.id)
    const found = entries.get(c.id)
    // An id comes twice only from a server that repeats itself.
    const here = arrived.get(c.id)?.entry ?? found?.entry
    const join =
      entry && here && found?.kind === c.kind
        ? joinOf(c.kind, here, entry)
        : null
    if (entry && here && join) {
      const newer = (here.updatedAt ?? 0) <= c.updatedAt
      if (newer ? join.sameAsThere : join.sameAsHere) {
        if (!newer) continue
        taken = join.asThere
        joined.delete(c.id)
      } else {
        taken = join.toSend(stampAfter([here.updatedAt, entry.updatedAt], now))
        joined.add(c.id)
      }
    } else if (mine !== undefined && mine > c.updatedAt) continue
    replaced.add(c.id)
    arrived.delete(c.id)
    arrived.set(c.id, { kind: c.kind, entry: taken })
  }

  // A list nothing arrived for stays the very same list, and a sync that
  // changed nothing gives back the calendar as it was. Building new lists on
  // every sync meant redrawing, working out and saving years of entries
  // twice a minute while nothing happened.
  const next = { ...d }
  let changed = false
  for (const kind of KINDS) {
    const key = LISTS[kind]
    const list = d[key] as Synced[]
    const added = [...arrived.values()].filter((a) => a.kind === kind)
    if (added.length === 0 && !list.some((x) => replaced.has(x.id))) continue
    const kept = list.filter((x) => !replaced.has(x.id))
    for (const a of added) if (a.entry) kept.push(a.entry)
    next[key] = kept as never
    changed = true
  }

  const unsynced = d.unsynced
    .filter(
      (id) => !replaced.has(id) && (!sentIds.has(id) || editedSince.has(id)),
    )
    .concat([...joined])
  const deleted = d.deleted.filter(
    (x) => !replaced.has(x.id) && (!sentIds.has(x.id) || editedSince.has(x.id)),
  )
  // Filtering only takes away, so the same length means the same ids.
  const sameUnsynced =
    joined.size === 0 && unsynced.length === d.unsynced.length
  const sameDeleted = deleted.length === d.deleted.length
  if (!changed && sameUnsynced && sameDeleted) return d
  return {
    ...next,
    unsynced: sameUnsynced ? d.unsynced : unsynced,
    deleted: sameDeleted ? d.deleted : deleted,
  }
}

/** What the sync server sends back: part of what changed, when there's a lot. */
export interface SyncReply {
  /** The number to ask from next time. */
  seq: number
  changes: Change[]
  /** True when another part is waiting. Servers before parts never say so. */
  more: boolean
  /** Which server this is; a new one gives a new id. Older servers don't say. */
  server?: string
}

/**
 * Whether the server lost what it had since this device last synced. A new
 * install at the same address has another id; one put back from an older
 * copy hasn't come as far as this device already had. Its numbers no longer
 * match, so asking for changes after the last one seen here would miss some,
 * and it lacks some of what this device sent before.
 */
export function startedOver(
  known: { seq: number; serverId?: string },
  reply: SyncReply,
): boolean {
  if (known.serverId && reply.server && reply.server !== known.serverId) {
    return true
  }
  return reply.seq < known.seq
}

/**
 * Checks what the sync server sent back. Returns the reply, or null if it
 * isn't one: an address that isn't a Quiet Calendar server can still answer
 * with JSON. Changes of kinds this version doesn't know are kept here and
 * left alone later; whether an entry itself is sound is checked as it's
 * applied.
 */
export function parseSyncReply(body: unknown): SyncReply | null {
  if (typeof body !== 'object' || body === null) return null
  const { seq, changes, more, server } = body as Record<string, unknown>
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
  if (!sound) return null
  return {
    seq: seq as number,
    changes: changes as Change[],
    more: more === true,
    ...(typeof server === 'string' && server ? { server } : {}),
  }
}

/** Marks every entry as unsynced, so connecting a device uploads all of it. */
export function markEverythingUnsynced(d: CalendarData): CalendarData {
  const ids = [
    ...KINDS.flatMap((kind) => (d[LISTS[kind]] as Synced[]).map((x) => x.id)),
    ...d.deleted.map((x) => x.id),
  ]
  return { ...d, unsynced: [...new Set([...d.unsynced, ...ids])] }
}
