import { useEffect, useEffectEvent, useState } from 'react'
import { readLocally, saveLocally } from '../localSave'
import { newId } from '../newId'
import {
  minutesFocused,
  paused,
  readFocus,
  resumed,
  started,
  type Focus,
  type FocusLengths,
  type SavedFocus,
} from './focus'

const FOCUS_KEY = 'quiet-calendar:focus'

/**
 * The focus timer of this device, the same in every tab. Calls `onFocused` once
 * a stretch is over or was stopped, with the minutes it was.
 */
export function useFocus(
  onFocused: (day: string, id: string, minutes: number) => void,
) {
  const [saved, setSaved] = useState(() => readFocus(readLocally(FOCUS_KEY)))
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === FOCUS_KEY) setSaved(readFocus(e.newValue))
    }
    window.addEventListener('storage', onStorage)
    return () => window.removeEventListener('storage', onStorage)
  }, [])

  const change = (to: Partial<SavedFocus>) => {
    const next = { ...saved, ...to }
    setSaved(next)
    saveLocally(FOCUS_KEY, JSON.stringify(next))
  }
  const { focus, lengths } = saved
  const note = (x: Focus) => {
    const minutes = minutesFocused(x, Date.now())
    if (!x.noted && minutes > 0) onFocused(x.day, x.id, minutes)
  }

  // Noted when the break begins, or on the next start if the app was closed.
  const breakBegan = useEffectEvent(() => {
    if (!focus || focus.noted) return
    note(focus)
    change({ focus: { ...focus, noted: true } })
  })
  useEffect(() => {
    if (!focus || focus.noted) return
    const left = focus.work * 60_000 - focus.done
    // Paused before it was over.
    if (focus.since === undefined && left > 0) return
    const wait = focus.since === undefined ? 0 : focus.since + left - Date.now()
    const timer = setTimeout(breakBegan, Math.max(0, wait) + 20)
    return () => clearTimeout(timer)
  }, [focus])

  return {
    focus,
    lengths,
    setLengths: (to: FocusLengths) => change({ lengths: to }),
    start: (title?: string) =>
      change({ focus: started(newId(), lengths, title, Date.now()) }),
    pause: () => focus && change({ focus: paused(focus, Date.now()) }),
    resume: () => focus && change({ focus: resumed(focus, Date.now()) }),
    stop: () => {
      if (focus) note(focus)
      change({ focus: null })
    },
  }
}

export type FocusTimer = ReturnType<typeof useFocus>
