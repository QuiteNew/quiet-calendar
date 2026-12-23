import { randomUUID } from 'node:crypto'
import { DatabaseSync } from 'node:sqlite'
import type { PushSubscriptionData } from './push.ts'

export type EntryKind = 'reminder' | 'block' | 'checklist' | 'checks'

/** An entry as it travels between devices and the server. */
export interface Change {
  id: string
  kind: EntryKind
  /** The entry itself, or null when it was deleted. */
  data: unknown
  /** Milliseconds since 1970, set by the device that made the change. */
  updatedAt: number
  deleted: boolean
}

export interface Store {
  /**
   * Which database this is, sent with every sync, so devices can tell when
   * the server started over and send everything again. A device asking from
   * beyond the last change here shows that changes were lost, such as by
   * putting back an older copy, and the database gets a new id from then on.
   */
  identify(since: number): string
  /** Saves changes. A change older than what is already stored is ignored. */
  apply(changes: Change[]): void
  /**
   * What changed after `seq`, oldest first, and the `seq` to ask from next
   * time. A large answer comes in parts: `more` says another part is waiting.
   */
  changesSince(seq: number): { seq: number; changes: Change[]; more: boolean }
  /** Every entry that isn't deleted, as the devices sent it. */
  currentEntries(): { kind: EntryKind; data: unknown }[]
  /** A stored server setting, such as the push keys. */
  getSetting(key: string): string | undefined
  setSetting(key: string, value: string): void
  /** Browsers that want push notifications. */
  subscriptions(): PushSubscriptionData[]
  /** What was pushed to a browser lately, as text of alerts.ts's own. */
  pushState(endpoint: string): string | null
  setPushState(endpoint: string, state: string): void
  /** Saves a subscription, replacing one with the same endpoint. */
  addSubscription(subscription: PushSubscriptionData): void
  removeSubscription(endpoint: string): void
  close(): void
}

interface Row {
  id: string
  kind: EntryKind
  data: string | null
  updated_at: number
  deleted: number
  seq: number
}

/**
 * About how much entry text one answer carries. Sent at once, ten years of
 * entries took a new device longer to download on a slow connection than it
 * waits for an answer, so it tried again forever and never got any.
 */
export const PAGE_CHARS = 512 * 1024

/**
 * Opens (or creates) the SQLite database at `path`. Every saved change gets a
 * new sequence number, so a device can ask for everything since the last
 * number it saw.
 */
export function openStore(path: string): Store {
  const db = new DatabaseSync(path)
  db.exec(`
    PRAGMA journal_mode = WAL;
    CREATE TABLE IF NOT EXISTS entries (
      id TEXT PRIMARY KEY,
      kind TEXT NOT NULL,
      data TEXT,
      updated_at INTEGER NOT NULL,
      deleted INTEGER NOT NULL DEFAULT 0,
      seq INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS entries_seq ON entries (seq);
    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS push_subscriptions (
      endpoint TEXT PRIMARY KEY,
      p256dh TEXT NOT NULL,
      auth TEXT NOT NULL
    );
  `)

  // Added to databases from before browsers said which clock they go by.
  const columns = db.prepare('PRAGMA table_info(push_subscriptions)').all()
  for (const name of ['clock', 'state']) {
    if (columns.some((c) => c.name === name)) continue
    db.exec(`ALTER TABLE push_subscriptions ADD COLUMN ${name} TEXT`)
  }

  const latestSeq = db.prepare(
    'SELECT COALESCE(MAX(seq), 0) AS seq FROM entries',
  )
  const findOne = db.prepare('SELECT updated_at FROM entries WHERE id = ?')
  const upsert = db.prepare(`
    INSERT INTO entries (id, kind, data, updated_at, deleted, seq)
    VALUES (?, ?, ?, ?, ?, ?)
    ON CONFLICT (id) DO UPDATE SET
      kind = excluded.kind,
      data = excluded.data,
      updated_at = excluded.updated_at,
      deleted = excluded.deleted,
      seq = excluded.seq
  `)
  const bump = db.prepare('UPDATE entries SET seq = ? WHERE id = ?')
  const since = db.prepare(
    'SELECT id, kind, data, updated_at, deleted, seq FROM entries WHERE seq > ? ORDER BY seq',
  )
  const current = db.prepare('SELECT kind, data FROM entries WHERE deleted = 0')
  const getSetting = db.prepare('SELECT value FROM settings WHERE key = ?')
  const setSetting = db.prepare(
    'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value',
  )
  const allSubscriptions = db.prepare(
    'SELECT endpoint, p256dh, auth, clock FROM push_subscriptions',
  )
  const addSubscription = db.prepare(
    'INSERT INTO push_subscriptions (endpoint, p256dh, auth, clock) VALUES (?, ?, ?, ?) ON CONFLICT (endpoint) DO UPDATE SET p256dh = excluded.p256dh, auth = excluded.auth, clock = excluded.clock',
  )
  const pushState = db.prepare(
    'SELECT state FROM push_subscriptions WHERE endpoint = ?',
  )
  const setPushState = db.prepare(
    'UPDATE push_subscriptions SET state = ? WHERE endpoint = ?',
  )
  const removeSubscription = db.prepare(
    'DELETE FROM push_subscriptions WHERE endpoint = ?',
  )

  const currentSeq = () => (latestSeq.get() as { seq: number }).seq

  const readSetting = (key: string) =>
    (getSetting.get(key) as { value: string } | undefined)?.value

  return {
    identify(after) {
      const known = readSetting('server-id')
      if (known && after <= currentSeq()) return known
      const id = randomUUID()
      setSetting.run('server-id', id)
      return id
    },

    apply(changes) {
      db.exec('BEGIN')
      try {
        let seq = currentSeq()
        for (const c of changes) {
          const existing = findOne.get(c.id) as
            { updated_at: number } | undefined
          // Newest edit wins. On a tie the stored one stays, so every device
          // ends up with the same version. The one that stays goes out again,
          // so the device that sent the older one gets it back even if it had
          // already fetched it, for example before deleting it there.
          if (existing && existing.updated_at >= c.updatedAt) {
            bump.run(++seq, c.id)
            continue
          }
          upsert.run(
            c.id,
            c.kind,
            c.deleted ? null : JSON.stringify(c.data),
            c.updatedAt,
            c.deleted ? 1 : 0,
            ++seq,
          )
        }
        db.exec('COMMIT')
      } catch (error) {
        db.exec('ROLLBACK')
        throw error
      }
    },

    changesSince(after) {
      const changes: Change[] = []
      let chars = 0
      // Lower than `after` when this database lost changes it once had, such
      // as one put back from an older copy, which tells the device so.
      let seq = currentSeq()
      let more = false
      for (const row of since.iterate(after)) {
        const r = row as unknown as Row
        const size = (r.data?.length ?? 0) + r.id.length + 64
        if (changes.length > 0 && chars + size > PAGE_CHARS) {
          more = true
          break
        }
        changes.push({
          id: r.id,
          kind: r.kind,
          data: r.data === null ? null : JSON.parse(r.data),
          updatedAt: r.updated_at,
          deleted: r.deleted === 1,
        })
        chars += size
        seq = r.seq
      }
      return { seq, changes, more }
    },

    currentEntries() {
      const rows = current.all() as unknown as Pick<Row, 'kind' | 'data'>[]
      return rows.map((r) => ({ kind: r.kind, data: JSON.parse(r.data!) }))
    },

    getSetting: readSetting,

    setSetting(key, value) {
      setSetting.run(key, value)
    },

    subscriptions() {
      const rows = allSubscriptions.all() as unknown as (Omit<
        PushSubscriptionData,
        'clock'
      > & { clock: string | null })[]
      return rows.map(({ endpoint, p256dh, auth, clock }) => ({
        endpoint,
        p256dh,
        auth,
        ...(clock ? { clock: JSON.parse(clock) } : {}),
      }))
    },

    pushState(endpoint) {
      const row = pushState.get(endpoint) as
        { state: string | null } | undefined
      return row?.state ?? null
    },

    setPushState(endpoint, state) {
      setPushState.run(state, endpoint)
    },

    addSubscription({ endpoint, p256dh, auth, clock }) {
      const saved = clock ? JSON.stringify(clock) : null
      addSubscription.run(endpoint, p256dh, auth, saved)
    },

    removeSubscription(endpoint) {
      removeSubscription.run(endpoint)
    },

    close() {
      db.close()
    },
  }
}
