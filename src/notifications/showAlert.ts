import { desktop } from '../desktop'
import { activeWorker } from './activeWorker'
import type { Alert } from './schedule'
import { canSnooze, savedSnooze, snoozeLabel } from './snooze'

/**
 * Shows `alert` as a system notification, if those are allowed. A page can't
 * put a button on one by itself, so where there is something to press, the
 * desktop app or the page's worker shows it. Chrome on Android shows none but
 * the worker's, so in a browser that does it for all of them.
 */
export async function showAlert(alert: Alert): Promise<void> {
  if (typeof Notification === 'undefined') return
  if (Notification.permission !== 'granted') return
  const { title, body, key, habit, line } = alert
  const minutes = savedSnooze()
  const later = canSnooze(key) ? snoozeLabel(minutes) : null
  if (desktop && (habit || line || later)) {
    const buttons = [
      ...(habit
        ? [{ text: habit.button, habit: { id: habit.id, day: habit.day } }]
        : []),
      ...(later ? [{ text: later, snooze: { key, minutes } }] : []),
    ]
    return desktop.notify({ title, body, line, buttons })
  }
  const options = { body, tag: key }
  const worker = await activeWorker(navigator.serviceWorker)
  if (worker) {
    // What is pressed is heard in public/sw.js, and then in usePressed.ts.
    const withButtons = {
      ...options,
      icon: '/favicon.svg',
      actions: [
        ...(habit ? [{ action: 'note', title: habit.button }] : []),
        ...(later ? [{ action: 'snooze', title: later }] : []),
      ],
      data: { habit, line, minutes },
    }
    return worker.showNotification(title, withButtons)
  }
  const shown = new Notification(title, options)
  // The desktop app's window may be closed to the tray.
  shown.onclick = () => (desktop ? void desktop.show() : window.focus())
}
