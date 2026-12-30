import { useCallback, useEffect, useRef, useState } from 'react'
import { DAY_MS } from '../calendar/dates'
import { deviceZone, type Clock } from '../calendar/timeZones'
import type { Reminder, TimeBlock } from '../calendar/types'
import { desktop } from '../desktop'
import { readLocally, saveLocally } from '../localSave'
import { notifications, withoutRepeats } from './missed'
import { alertsBetween, inTime, type Alert, type Lists } from './schedule'
import { clockKey, lookFrom, readShown } from './zoneChange'

const CHECK_EVERY_MS = 10_000
/** Alerts missed by more than this while the app was closed are skipped. */
const TOO_LATE_MS = DAY_MS
/** When the app last looked for due alerts, so closing it doesn't lose any. */
const LAST_CHECK_KEY = 'quiet-calendar:last-check'
/** The time zone the device was in then. */
const LAST_ZONE_KEY = 'quiet-calendar:last-zone'
/** The alerts shown lately, so a trip west doesn't bring them again. */
const SHOWN_KEY = 'quiet-calendar:shown'

function showNotification(alert: Alert) {
  if (typeof Notification === 'undefined') return
  if (Notification.permission !== 'granted') return
  if (desktop && alert.habit) {
    const { title, body, habit } = alert
    void desktop.notify({ title, body, button: habit.button, habit })
    return
  }
  const shown = new Notification(alert.title, {
    body: alert.body,
    tag: alert.key,
  })
  // The desktop app's window may be closed to the tray.
  shown.onclick = () => (desktop ? void desktop.show() : window.focus())
}

/**
 * While the app is open, shows a browser notification for every reminder and
 * time block alert that
 * comes due. Alerts missed while the app was closed are shown on the next
 * open, unless they are older than a day. Also returns the alerts shown this
 * session, for an in-page banner.
 */
export function useReminderNotifications(
  reminders: Reminder[],
  blocks: TimeBlock[],
  lists: Lists,
  clock: Clock,
) {
  const latest = useRef({ reminders, blocks, lists, clock })
  /** When this page last checked, in ms; 0 before the first check. */
  const lastCheck = useRef(0)
  const [due, setDue] = useState<Alert[]>([])

  useEffect(() => {
    latest.current = { reminders, blocks, lists, clock }
  })

  useEffect(() => {
    let shown = readShown(readLocally(SHOWN_KEY), Date.now())
    let lastZone = readLocally(LAST_ZONE_KEY)

    function check() {
      const now = Date.now()
      const { clock } = latest.current
      // The entries are still those of the zone before: the next look, once
      // they have been worked out for this one.
      if (clock.zone !== deviceZone()) return
      // Kept in memory too: with storage full the saved time stays behind,
      // and going by it alone every check would look at nothing.
      const last =
        Math.max(Number(readLocally(LAST_CHECK_KEY)) || 0, lastCheck.current) ||
        now
      lastCheck.current = now
      const from = Math.max(lookFrom(last, lastZone, clock), now - TOO_LATE_MS)
      saveLocally(LAST_CHECK_KEY, String(now))
      if (lastZone !== clock.zone) saveLocally(LAST_ZONE_KEY, clock.zone)
      lastZone = clock.zone

      const fresh = alertsBetween(
        latest.current.reminders,
        latest.current.blocks,
        from,
        now,
        latest.current.lists,
      ).filter((a) => inTime(a, now) && !(clockKey(a.key) in shown))
      if (fresh.length === 0) return
      // Another tab may have shown some too.
      shown = { ...readShown(readLocally(SHOWN_KEY), now), ...shown }
      for (const a of fresh) shown[clockKey(a.key)] = now
      saveLocally(SHOWN_KEY, JSON.stringify(shown))
      for (const a of notifications(fresh, now)) showNotification(a)
      setDue((d) => [...d, ...withoutRepeats(fresh)])
    }

    check()
    const timer = setInterval(check, CHECK_EVERY_MS)
    document.addEventListener('visibilitychange', check)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', check)
    }
  }, [])

  const dismiss = useCallback(
    (key: string) => setDue((d) => d.filter((a) => a.key !== key)),
    [],
  )

  const dismissAll = useCallback(() => setDue([]), [])

  return { due, dismiss, dismissAll }
}
