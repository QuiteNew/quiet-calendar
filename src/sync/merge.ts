import type {
  CalendarData,
  EntryKind,
  Reminder,
  TimeBlock,
} from '../calendar/types'

/** A reminder or time block as it travels to and from the sync server. */
export interface Change {
  id: string
  kind: EntryKind
  /** The entry itself, or null when it was deleted. */
  data: Reminder | TimeBlock | null
  updatedAt: number
  deleted: boolean
}

/** When the entry with `id` last changed here, or undefined if it isn't here. */
function localTime(d: CalendarData, id: string): number | undefined {
  const entry =
    d.reminders.find((r) => r.id === id) ?? d.blocks.find((b) => b.id === id)
  if (entry) return entry.updatedAt ?? 0
  return d.deleted.find((x) => x.id === id)?.updatedAt
}

/** Everything changed here since the last sync, ready to send. */
export function outgoingChanges(d: CalendarData): Change[] {
  const changes: Change[] = []
  for (const id of d.unsynced) {
    const reminder = d.reminders.find((r) => r.id === id)
    const block = d.blocks.find((b) => b.id === id)
    const deletion = d.deleted.find((x) => x.id === id)
    if (reminder) {
      changes.push({
        id,
        kind: 'reminder',
        data: reminder,
        updatedAt: reminder.updatedAt ?? 0,
        deleted: false,
      })
    } else if (block) {
      changes.push({
        id,
        kind: 'block',
        data: block,
        updatedAt: block.updatedAt ?? 0,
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
 * which go out with the next sync.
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

  let { reminders, blocks, deleted } = d
  for (const c of incoming) {
    const mine = localTime(d, c.id)
    if (mine !== undefined && mine > c.updatedAt) continue

    reminders = reminders.filter((r) => r.id !== c.id)
    blocks = blocks.filter((b) => b.id !== c.id)
    deleted = deleted.filter((x) => x.id !== c.id)
    if (c.deleted || !c.data) continue
    const entry = { ...c.data, id: c.id, updatedAt: c.updatedAt }
    if (c.kind === 'reminder') reminders = [...reminders, entry as Reminder]
    else blocks = [...blocks, entry as TimeBlock]
  }

  return {
    ...d,
    reminders,
    blocks,
    unsynced: d.unsynced.filter(
      (id) => !sentIds.has(id) || editedSince.has(id),
    ),
    deleted: deleted.filter((x) => !sentIds.has(x.id) || editedSince.has(x.id)),
  }
}

/** Marks every entry as unsynced, so connecting a device uploads all of it. */
export function markEverythingUnsynced(d: CalendarData): CalendarData {
  const ids = [
    ...d.reminders.map((r) => r.id),
    ...d.blocks.map((b) => b.id),
    ...d.deleted.map((x) => x.id),
  ]
  return { ...d, unsynced: [...new Set([...d.unsynced, ...ids])] }
}
