/**
 * The change time for a new version of an entry whose versions so far, here
 * or deleted, were stamped `previous`. Usually that is now. But the newest
 * stamp wins a sync, and a device whose clock was ahead may have stamped the
 * entry in the future: an edit stamped now would then lose to the version it
 * replaced, on every device, until this clock caught up. So it goes just
 * after the latest one instead. A device whose clock is behind gets the same:
 * its edits no longer lose to the versions they replace.
 */
export function stampAfter(
  previous: (number | undefined)[],
  now = Date.now(),
): number {
  let latest = -Infinity
  for (const p of previous) {
    if (typeof p === 'number' && Number.isFinite(p))
      latest = Math.max(latest, p)
  }
  // The latest time a date can hold, which the servers take as the last.
  return Math.min(Math.max(now, latest + 1), 8.64e15)
}
