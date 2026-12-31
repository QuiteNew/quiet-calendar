import { useEffect, useEffectEvent } from 'react'
import { makeBackup } from './calendar/backup'
import type { CalendarData } from './calendar/types'
import { desktop } from './desktop'
import { currentSettings } from './settingsBackup'

/** How often to look whether a new day needs its copy. */
const LOOK_EVERY_MS = 60_000

/** An empty calendar would only push out copies of what was in it. */
const isEmpty = (d: CalendarData) =>
  d.reminders.length === 0 &&
  d.blocks.length === 0 &&
  d.checks.length === 0 &&
  d.checklists.every((x) => x.items.length === 0)

/** Gives the desktop app a copy of the calendar to keep, once a day. */
export function useDailyCopy(data: CalendarData) {
  const look = useEffectEvent(async () => {
    if (!desktop || isEmpty(data) || !(await desktop.copyDue())) return
    await desktop.keepCopy(makeBackup(data, undefined, currentSettings()))
  })
  useEffect(() => {
    if (!desktop) return
    // One that can't be saved is tried again; Settings says how old the last is.
    const onLook = () => void look().catch(() => {})
    onLook()
    const timer = setInterval(onLook, LOOK_EVERY_MS)
    return () => clearInterval(timer)
  }, [])
}
