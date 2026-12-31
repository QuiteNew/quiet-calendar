import { LocalNotifications } from '@capacitor/local-notifications'
import { useEffect, useEffectEvent } from 'react'
import { flushSync } from 'react-dom'
import { isDayKey } from '../calendar/shape'
import { desktop } from '../desktop'
import type { HabitNote, Pressed } from './habitNote'
import { NOTE_ACTION } from './nativeScheduler'
import { readSnooze, savedSnooze, type SnoozeNote } from './snooze'
import { tellWorkerSnooze } from './snoozeInWorker'
import { isNativeApp } from './useNativeNotifications'

/**
 * Hears what is pressed on the app's notifications, also while the page is in
 * the background or the window closed to the tray: the buttons that note a habit
 * and that put an alert off, and the reminder of the line about a day.
 */
export function usePressed({
  onHabit,
  onLine,
  onSnooze,
}: {
  onHabit: (note: HabitNote) => void
  /** Given the day the line is about. */
  onLine: (day: string) => void
  onSnooze: (note: SnoozeNote) => void
}) {
  // Several can come at once, when the app was started by one or was asleep.
  // Each has to see what the one before it noted, or it would undo that.
  const answer = ({ habit, line, snooze }: Pressed) => {
    if (habit) onHabit(habit)
    if (line) onLine(line)
    const later = readSnooze(snooze)
    if (later) onSnooze(later)
  }
  const hear = useEffectEvent((x: Pressed) => flushSync(() => answer(x)))
  const hearOnOpening = useEffectEvent(answer)

  useEffect(() => {
    if (!desktop) return
    const app = desktop
    const take = () => {
      app
        .takePressed()
        .then((all) => all.forEach((x) => hear(x)))
        .catch(() => {})
    }
    // One may have been pressed before the page was there, which then started
    // the app.
    take()
    return app.onPressed(take)
  }, [])

  // In a browser its worker hears it, and tells the page; see public/sw.js.
  useEffect(() => {
    const worker = navigator.serviceWorker
    if (!worker) return
    void tellWorkerSnooze(savedSnooze())
    const onMessage = (e: MessageEvent) => hear(Object(e.data))
    worker.addEventListener('message', onMessage)
    return () => worker.removeEventListener('message', onMessage)
  }, [])

  // On Android the press starts the app, which steps back again by itself after
  // a habit's button; see MainActivity. One from before the page was there is
  // kept for it, but only for the first that listens, so there is just this.
  useEffect(() => {
    if (!isNativeApp) return
    const listening = LocalNotifications.addListener(
      'localNotificationActionPerformed',
      ({ actionId, notification: { extra } }) => {
        hear(
          actionId === NOTE_ACTION ? { habit: extra } : { line: extra?.line },
        )
      },
    )
    return () => void listening.then((x) => x.remove())
  }, [])

  // With no page open, it was opened for this, which its address says.
  useEffect(() => {
    const given = new URLSearchParams(location.hash.slice(1))
    const [id, day, line, key] = ['habit', 'day', 'line', 'snooze'].map((x) =>
      given.get(x),
    )
    if (!id && !line && !key) return
    history.replaceState(null, '', location.pathname)
    hearOnOpening({
      habit: id && isDayKey(day) ? { id, day } : undefined,
      line: isDayKey(line) ? line : undefined,
      snooze: key ? { key, minutes: Number(given.get('minutes')) } : undefined,
    })
  }, [])
}
