import { Capacitor } from '@capacitor/core'
import { LocalNotifications } from '@capacitor/local-notifications'
import { useCallback, useEffect, useRef } from 'react'
import { DAY_MS } from '../calendar/dates'
import type { Reminder, TimeBlock } from '../calendar/types'
import { alertsBetween, type Alert } from './schedule'

export const isNativeApp = Capacitor.isNativePlatform()

/** How far ahead notifications are handed to Android. */
const LOOK_AHEAD_MS = 7 * DAY_MS
/** Android keeps a limited number of alarms per app; stay well below it. */
const MAX_SCHEDULED = 200
/** Wait this long after a change before rescheduling, to group quick edits. */
const AFTER_CHANGE_MS = 1_000

/** Turns an alert's key into the whole number id Android needs (FNV-1a). */
function notificationId(key: string): number {
  let hash = 0x811c9dc5
  for (let i = 0; i < key.length; i++) {
    hash ^= key.charCodeAt(i)
    hash = Math.imul(hash, 0x01000193)
  }
  return hash & 0x7fffffff
}

async function reschedule(reminders: Reminder[], blocks: TimeBlock[]) {
  const { display } = await LocalNotifications.checkPermissions()
  if (display !== 'granted') return

  const pending = await LocalNotifications.getPending()
  if (pending.notifications.length > 0) {
    await LocalNotifications.cancel({
      notifications: pending.notifications.map((n) => ({ id: n.id })),
    })
  }

  const now = Date.now()
  const alerts: Alert[] = alertsBetween(
    reminders,
    blocks,
    now,
    now + LOOK_AHEAD_MS,
  ).slice(0, MAX_SCHEDULED)
  if (alerts.length === 0) return

  await LocalNotifications.schedule({
    notifications: alerts.map((a) => ({
      id: notificationId(a.key),
      title: a.title,
      body: a.body,
      schedule: { at: new Date(a.at), allowWhileIdle: true },
    })),
  })
}

/**
 * In the Android app, hands the next week of alerts to Android as scheduled
 * notifications, so they arrive even when the app is closed. Reschedules after
 * every change and whenever the app comes back to the front, which also moves
 * the week forward. Does nothing in a browser.
 */
export function useNativeNotifications(
  reminders: Reminder[],
  blocks: TimeBlock[],
) {
  const latest = useRef({ reminders, blocks })
  useEffect(() => {
    latest.current = { reminders, blocks }
  })

  useEffect(() => {
    if (!isNativeApp) return
    const timer = setTimeout(
      () => reschedule(reminders, blocks).catch(console.error),
      AFTER_CHANGE_MS,
    )
    return () => clearTimeout(timer)
  }, [reminders, blocks])

  useEffect(() => {
    if (!isNativeApp) return
    const onVisible = () => {
      if (document.visibilityState !== 'visible') return
      const { reminders, blocks } = latest.current
      reschedule(reminders, blocks).catch(console.error)
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => document.removeEventListener('visibilitychange', onVisible)
  }, [])

  /** Schedules right away, for example just after permission was given. */
  const rescheduleNow = useCallback(() => {
    if (!isNativeApp) return
    const { reminders, blocks } = latest.current
    reschedule(reminders, blocks).catch(console.error)
  }, [])

  return { rescheduleNow }
}

/** Asks Android for permission to show notifications. Returns true if allowed. */
export async function requestNativePermission(): Promise<boolean> {
  const { display } = await LocalNotifications.requestPermissions()
  return display === 'granted'
}

/** Whether Android currently allows notifications, or null if not yet asked. */
export async function nativePermission(): Promise<boolean | null> {
  const { display } = await LocalNotifications.checkPermissions()
  return display === 'granted' ? true : display === 'denied' ? false : null
}
