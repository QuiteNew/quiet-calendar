import { LocalNotifications } from '@capacitor/local-notifications'
import { useEffect, useEffectEvent } from 'react'
import { flushSync } from 'react-dom'
import { isDayKey } from '../calendar/shape'
import { desktop } from '../desktop'
import type { HabitNote } from './habitNote'
import { NOTE_ACTION } from './nativeScheduler'
import { isNativeApp } from './useNativeNotifications'

/**
 * Calls `onNote` when the button on a habit's notification is pressed, also
 * while the page is in the background or the window closed to the tray.
 */
export function useHabitButton(onNote: (note: HabitNote) => void) {
  // Several can come at once, when the app was started by one or was asleep.
  // Each has to see what the one before it noted, or it would undo that.
  const note = useEffectEvent((x: HabitNote) => flushSync(() => onNote(x)))
  const noteOnOpening = useEffectEvent(onNote)

  useEffect(() => {
    if (!desktop) return
    const app = desktop
    const take = () => {
      app
        .takeHabits()
        .then((habits) => habits.forEach((x) => note(x)))
        .catch(() => {})
    }
    // One may have been pressed before the page was there, which then started
    // the app.
    take()
    return app.onHabit(take)
  }, [])

  // In a browser its worker hears it, and tells the page; see public/sw.js.
  useEffect(() => {
    const worker = navigator.serviceWorker
    if (!worker) return
    const onMessage = (e: MessageEvent) => {
      if (e.data?.habit) note(e.data.habit)
    }
    worker.addEventListener('message', onMessage)
    return () => worker.removeEventListener('message', onMessage)
  }, [])

  // On Android the press starts the app, which steps back again by itself; see
  // MainActivity. One from before the page was there is kept for it.
  useEffect(() => {
    if (!isNativeApp) return
    const listening = LocalNotifications.addListener(
      'localNotificationActionPerformed',
      ({ actionId, notification }) => {
        if (actionId === NOTE_ACTION) note(notification.extra)
      },
    )
    return () => void listening.then((x) => x.remove())
  }, [])

  // With no page open, it was opened to note this.
  useEffect(() => {
    const given = new URLSearchParams(location.hash.slice(1))
    const [id, day] = [given.get('habit'), given.get('day')]
    if (!id || !isDayKey(day)) return
    history.replaceState(null, '', location.pathname)
    noteOnOpening({ id, day })
  }, [])
}
