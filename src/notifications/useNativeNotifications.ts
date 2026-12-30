import { Capacitor } from '@capacitor/core'
import { LocalNotifications } from '@capacitor/local-notifications'
import { useEffect } from 'react'
import type { Reminder, TimeBlock } from '../calendar/types'
import type { Focus } from '../focus/focus'
import { readLocally, saveLocally } from '../localSave'
import {
  HABIT_ACTIONS,
  nativeScheduler,
  type Calendar,
} from './nativeScheduler'
import type { Lists } from './schedule'

export const isNativeApp = Capacitor.isNativePlatform()

/** The alerts handed to Android, to know later which have rung. */
const PLAN_KEY = 'quiet-calendar:native-plan'

// Android calls go through one after another, so this one is before any plan.
if (isNativeApp) {
  LocalNotifications.registerActionTypes({ types: HABIT_ACTIONS }).catch(
    (error) => console.warn("Couldn't set up the buttons:", error),
  )
}

/** Wait this long after a change before rescheduling, to group quick edits. */
const AFTER_CHANGE_MS = 1_000

/** The calendar as last rendered, for the scheduler to read when it runs. */
let latest: Calendar = {
  reminders: [],
  blocks: [],
  lists: { checklists: [], checks: [] },
  focus: null,
}
/** One scheduler for the whole app, so its runs never overlap. */
const reschedule = nativeScheduler(LocalNotifications, () => latest, {
  read: () => readLocally(PLAN_KEY),
  write: (text) => void saveLocally(PLAN_KEY, text),
})

/**
 * In the Android app, hands the next month of alerts to Android as scheduled
 * notifications, so they arrive even when the app is closed. Reschedules after
 * every change and whenever the app comes back to the front, which also moves
 * the month forward. Does nothing in a browser.
 */
export function useNativeNotifications(
  reminders: Reminder[],
  blocks: TimeBlock[],
  lists: Lists,
  focus: Focus | null,
) {
  useEffect(() => {
    latest = { reminders, blocks, lists, focus }
  })
  const { checklists, checks } = lists

  useEffect(() => {
    if (!isNativeApp) return
    const timer = setTimeout(reschedule, AFTER_CHANGE_MS)
    return () => clearTimeout(timer)
  }, [reminders, blocks, checklists, checks, focus])

  useEffect(() => {
    if (!isNativeApp) return
    const onVisible = () => {
      if (document.visibilityState === 'visible') reschedule()
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => document.removeEventListener('visibilitychange', onVisible)
  }, [])

  /** Schedules right away, for example just after permission was given. */
  const rescheduleNow = () => {
    if (isNativeApp) reschedule()
  }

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
