import { useEffect, useRef } from 'react'
import type { Reminder } from '../calendar/types'
import { formatTime } from '../calendar/dates'

const CHECK_EVERY_MS = 10_000
/** Reminders overdue by more than this are marked done without a notification. */
const TOO_LATE_MS = 24 * 60 * 60 * 1000

function showNotification(reminder: Reminder) {
  if (typeof Notification === 'undefined') return
  if (Notification.permission !== 'granted') return
  new Notification(reminder.title, {
    body: `Reminder · ${formatTime(new Date(reminder.at))}`,
    tag: reminder.id,
  })
}

/**
 * Checks for due reminders while the app is open, shows a browser
 * notification for each one, then marks it as notified so it only fires once.
 */
export function useReminderNotifications(
  reminders: Reminder[],
  markNotified: (ids: string[]) => void,
) {
  const latest = useRef({ reminders, markNotified })
  const fired = useRef(new Set<string>())

  useEffect(() => {
    latest.current = { reminders, markNotified }
  })

  useEffect(() => {
    function check() {
      const { reminders, markNotified } = latest.current
      const now = Date.now()
      const due = reminders.filter(
        (r) =>
          !r.notifiedAt &&
          !fired.current.has(r.id) &&
          new Date(r.at).getTime() <= now,
      )
      if (due.length === 0) return

      for (const r of due) {
        fired.current.add(r.id)
        if (now - new Date(r.at).getTime() < TOO_LATE_MS) showNotification(r)
      }
      markNotified(due.map((r) => r.id))
    }

    check()
    const timer = setInterval(check, CHECK_EVERY_MS)
    document.addEventListener('visibilitychange', check)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', check)
    }
  }, [])
}
