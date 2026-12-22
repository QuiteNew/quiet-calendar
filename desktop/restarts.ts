const SOON_MS = 500
const LATER_MS = 60_000
/** This many crashes within LATER_MS are put right at once. */
const AT_ONCE = 3

/**
 * How long to wait before starting the page again after it crashed at the
 * times in `crashes`, the last one included. A page that keeps crashing is
 * tried once a minute rather than over and over.
 */
export function waitAfterCrash(crashes: number[], now: number): number {
  const lately = crashes.filter((at) => now - at < LATER_MS)
  return lately.length <= AT_ONCE ? SOON_MS : LATER_MS
}
