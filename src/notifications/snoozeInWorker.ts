import { snoozeLabel } from './snooze'

/** The cache of public/sw.js, and where in it that looks this up. */
const CACHE = 'quiet-calendar-app'
const PLACE = '/snooze'

/**
 * Tells the page's worker how long Snooze takes. It puts that on the button of
 * the notifications it is pushed, and can't read what the page keeps.
 */
export async function tellWorkerSnooze(minutes: number): Promise<void> {
  if (!navigator.serviceWorker) return
  try {
    const cache = await caches.open(CACHE)
    const button = snoozeLabel(minutes)
    await cache.put(PLACE, Response.json({ minutes, button }))
  } catch {
    // Without room for it, the worker's own ten minutes do.
  }
}
