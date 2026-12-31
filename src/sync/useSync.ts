import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { formatTime } from '../calendar/dates'
import type { CalendarData } from '../calendar/types'
import {
  SETTINGS_KEY,
  SyncError,
  loadSyncSettings,
  postSync,
  saveSyncSettings,
  type SyncSettings,
} from './api'
import {
  applyIncoming,
  markEverythingUnsynced,
  nextBatch,
  outgoingChanges,
  startedOver,
  waitingMark,
  type Change,
} from './merge'

const SYNC_EVERY_MS = 30_000
/** Wait this long after a local change before syncing, to group quick edits. */
const AFTER_CHANGE_MS = 1_500

export type SyncStatus =
  | { state: 'off' }
  | { state: 'syncing' }
  | { state: 'ok'; at: number }
  | { state: 'error'; message: string }

/**
 * Keeps calendar data in step with the sync server while a token is set:
 * every 30 seconds, shortly after each local change, and when the tab comes
 * back into view.
 */
export function useSync(
  data: CalendarData,
  updateAll: (
    change: (d: CalendarData) => CalendarData,
    deletions?: { id: string; updatedAt: number }[],
  ) => void,
) {
  const [settings, setSettings] = useState(loadSyncSettings)
  const [status, setStatus] = useState<SyncStatus>(() =>
    settings.token
      ? settings.lastSyncedAt
        ? { state: 'ok', at: settings.lastSyncedAt }
        : { state: 'syncing' }
      : { state: 'off' },
  )

  const latest = useRef({ data, settings })
  const busy = useRef(false)
  /** Set when a sync was asked for while one was running. */
  const again = useRef(false)
  const [rerun, setRerun] = useState(0)
  useEffect(() => {
    latest.current = { data, settings }
  })

  const changeSettings = useCallback((next: SyncSettings) => {
    saveSyncSettings(next)
    latest.current.settings = next
    setSettings(next)
  }, [])

  // Sync turned off, or connected elsewhere, in another tab or window of the
  // app: this one follows, or it would save its own settings back at the end
  // of its next sync and turn sync on again. How far another tab has synced
  // goes with the calendar it had, so that part stays this tab's own.
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key !== SETTINGS_KEY) return
      const theirs = loadSyncSettings()
      const mine = latest.current.settings
      if (theirs.token === mine.token && theirs.serverUrl === mine.serverUrl) {
        return
      }
      latest.current.settings = theirs
      setSettings(theirs)
      setStatus(theirs.token ? { state: 'syncing' } : { state: 'off' })
    }
    window.addEventListener('storage', onStorage)
    return () => window.removeEventListener('storage', onStorage)
  }, [])

  const syncNow = useCallback(async () => {
    const { data, settings } = latest.current
    if (!settings.token) return
    if (busy.current) {
      again.current = true
      return
    }
    busy.current = true
    setStatus({ state: 'syncing' })
    try {
      const {
        batch: sent,
        tooLarge,
        more: moreToSend,
      } = nextBatch(outgoingChanges(data))
      const reply = await postSync(
        settings.serverUrl,
        settings.token,
        settings.seq,
        sent,
      )
      // The token may have been removed while the request was out.
      if (latest.current.settings.token !== settings.token) return
      const serverId = reply.server ?? settings.serverId
      // Everything goes out to it again, and all it has comes in.
      if (startedOver(settings, reply)) {
        updateAll(markEverythingUnsynced)
        changeSettings({
          ...latest.current.settings,
          seq: 0,
          serverId,
        })
        again.current = true
        return
      }
      updateAll(
        (d) => applyIncoming(d, sent, reply.changes),
        reply.changes.filter((c) => c.deleted),
      )
      const at = Date.now()
      changeSettings({
        ...latest.current.settings,
        seq: reply.seq,
        lastSyncedAt: at,
        serverId,
      })
      // A large calendar goes and comes in parts, one after another. A server
      // that says there's more has to have moved on, or this would ask it for
      // the same part again and again.
      const moreToFetch = reply.more && reply.seq > settings.seq
      if (moreToSend || moreToFetch) {
        again.current = true
      } else {
        setStatus(
          tooLarge.length > 0
            ? { state: 'error', message: tooLargeMessage(tooLarge[0]) }
            : { state: 'ok', at },
        )
      }
    } catch (error) {
      setStatus({
        state: 'error',
        message: error instanceof SyncError ? error.message : 'Syncing failed.',
      })
    } finally {
      busy.current = false
      if (again.current) {
        again.current = false
        setRerun((n) => n + 1)
      }
    }
  }, [updateAll, changeSettings])

  // A sync right away, then regularly, and when the tab is shown again or the
  // network comes back.
  useEffect(() => {
    if (!settings.token) return
    syncNow()
    const onVisible = () => {
      if (document.visibilityState === 'visible') syncNow()
    }
    const timer = setInterval(syncNow, SYNC_EVERY_MS)
    document.addEventListener('visibilitychange', onVisible)
    window.addEventListener('online', syncNow)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', onVisible)
      window.removeEventListener('online', syncNow)
    }
  }, [settings.token, syncNow])

  // A sync shortly after local changes, which also sends any batch left over.
  const pending = data.unsynced.length
  const waiting = useMemo(() => waitingMark(data), [data])
  useEffect(() => {
    if (!settings.token || waiting === 0) return
    const timer = setTimeout(syncNow, AFTER_CHANGE_MS)
    return () => clearTimeout(timer)
  }, [waiting, settings.token, syncNow])

  // Runs the sync that was asked for while another one was busy.
  useEffect(() => {
    if (rerun > 0) syncNow()
  }, [rerun, syncNow])

  const connect = useCallback(
    (serverUrl: string, token: string) => {
      // Start from scratch: fetch everything and upload everything local.
      updateAll(markEverythingUnsynced)
      changeSettings({ token, serverUrl, seq: 0 })
      setStatus({ state: 'syncing' })
    },
    [updateAll, changeSettings],
  )

  const disconnect = useCallback(() => {
    changeSettings({
      token: '',
      serverUrl: latest.current.settings.serverUrl,
      seq: 0,
    })
    setStatus({ state: 'off' })
  }, [changeSettings])

  /**
   * Keeps a server address from a backup for the connect form, while sync
   * is off. A connected sync keeps its own. Returns whether it was kept.
   */
  const offerServerUrl = useCallback(
    (serverUrl: string) => {
      const current = latest.current.settings
      if (current.token || current.serverUrl === serverUrl) return false
      changeSettings({ ...current, serverUrl })
      return true
    },
    [changeSettings],
  )

  return {
    status,
    pending,
    offerServerUrl,
    serverUrl: settings.serverUrl,
    token: settings.token,
    connect,
    disconnect,
    syncNow,
  }
}

/** Says which entry can't be synced and what lets it go. */
function tooLargeMessage(change: Change) {
  const entry = change.data
  const name = entry && 'title' in entry ? `“${entry.title}”` : 'An entry'
  // In the words of the form the entry is edited in.
  const fix =
    change.kind === 'reminder'
      ? 'Shorten its description'
      : change.kind === 'block'
        ? 'Shorten its note'
        : 'Make it smaller'
  return `${name} is too large to sync. ${fix} and it goes with the next sync.`
}

/** A few words on how syncing is going, for the sidebar. */
export function syncSummary(status: SyncStatus, pending: number) {
  switch (status.state) {
    case 'off':
      return 'Sync off'
    case 'syncing':
      return 'Syncing…'
    case 'error':
      return 'Sync problem'
    case 'ok':
      return pending > 0
        ? `${pending} change${pending === 1 ? '' : 's'} waiting`
        : `Synced ${formatTime(new Date(status.at))}`
  }
}
