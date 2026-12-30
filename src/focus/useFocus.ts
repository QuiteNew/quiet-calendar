import { useEffect, useState } from 'react'
import { readLocally, saveLocally } from '../localSave'
import { newId } from '../newId'
import {
  paused,
  readFocus,
  resumed,
  started,
  type FocusLengths,
  type SavedFocus,
} from './focus'

const FOCUS_KEY = 'quiet-calendar:focus'

/** The focus timer of this device, the same in every tab. */
export function useFocus() {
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
  return {
    focus,
    lengths,
    setLengths: (to: FocusLengths) => change({ lengths: to }),
    start: (title?: string) =>
      change({ focus: started(newId(), lengths, title, Date.now()) }),
    pause: () => focus && change({ focus: paused(focus, Date.now()) }),
    resume: () => focus && change({ focus: resumed(focus, Date.now()) }),
    stop: () => change({ focus: null }),
  }
}

export type FocusTimer = ReturnType<typeof useFocus>
