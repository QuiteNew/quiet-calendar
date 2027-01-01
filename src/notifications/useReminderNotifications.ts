import { useCallback, useEffect, useRef, useState } from 'react'
import { DAY_MS } from '../calendar/dates'
import { deviceZone, type Clock } from '../calendar/timeZones'
import type { Reminder, TimeBlock } from '../calendar/types'
import type { Focus } from '../focus/focus'
import { focusAlerts, focusAlertsBetween } from '../focus/focusAlerts'
import { readLocally, saveLocally } from '../localSave'
import { notifications, withoutOutdone, withoutRepeats } from './missed'
import { alertsBetween, inTime, type Alert, type Lists } from './schedule'
import { showAlert } from './showAlert'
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

/**
 * While the app is open, shows a browser notification for every reminder and
 * time block alert that comes due, and when a stretch of focus is over. Alerts
 * missed while the app was closed are shown on the next open, unless they are
 * older than a day. Also returns the alerts shown this session, for an in-page
 * banner.
 */
export function useReminderNotifications(
  reminders: Reminder[],
  blocks: TimeBlock[],
  lists: Lists,
  clock: Clock,
  focus: Focus | null,
) {
  const latest = useRef({ reminders, blocks, lists, clock, focus })
  /** When this page last checked, in ms; 0 before the first check. */
  const lastCheck = useRef(0)
  const [due, setDue] = useState<Alert[]>([])
  /** Looks for due alerts at once, rather than when it is time again. */
  const look = useRef(() => {})

  useEffect(() => {
    latest.current = { reminders, blocks, lists, clock, focus }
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

      const fresh = [
        ...alertsBetween(
          latest.current.reminders,
          latest.current.blocks,
          from,
          now,
          latest.current.lists,
        ),
        ...focusAlertsBetween(latest.current.focus, from, now),
      ].filter((a) => inTime(a, now) && !(clockKey(a.key) in shown))
      if (fresh.length === 0) return
      // Another tab may have shown some too.
      shown = { ...readShown(readLocally(SHOWN_KEY), now), ...shown }
      for (const a of fresh) shown[clockKey(a.key)] = now
      saveLocally(SHOWN_KEY, JSON.stringify(shown))
      for (const a of notifications(fresh, now)) void showAlert(a)
      setDue((d) => withoutOutdone([...d, ...withoutRepeats(fresh)]))
    }

    look.current = check
    check()
    const timer = setInterval(check, CHECK_EVERY_MS)
    document.addEventListener('visibilitychange', check)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', check)
    }
  }, [])

  // The end of a stretch of focus is waited for to the second.
  useEffect(() => {
    const timers = focusAlerts(focus)
      .map((x) => x.at - Date.now())
      .filter((wait) => wait > 0)
      .map((wait) => setTimeout(() => look.current(), wait + 20))
    return () => timers.forEach(clearTimeout)
  }, [focus])

  const dismiss = useCallback(
    (key: string) => setDue((d) => d.filter((a) => a.key !== key)),
    [],
  )

  const dismissAll = useCallback(() => setDue([]), [])

  /** Puts one back that was dismissed. */
  const bringBack = useCallback(
    (alert: Alert) => setDue((d) => [...d, alert]),
    [],
  )

  return { due, dismiss, dismissAll, bringBack }
}
