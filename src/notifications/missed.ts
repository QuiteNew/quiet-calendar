import type { Alert } from './schedule.ts'

/** Later than this, an alert was missed rather than shown on time. */
const MISSED_MS = 2 * 60_000
/** Up to this many missed alerts are still shown one by one. */
const ONE_BY_ONE = 3
/** How many of them a single notification names. */
const NAMED = 4

/**
 * Alerts found in one look, with each reminder once. After a night asleep
 * every time it would have been sent again comes due at the same moment, and
 * the first one says it all. Two different days of a reminder both stay.
 */
export function withoutRepeats(alerts: Alert[]): Alert[] {
  const seen = new Set<string>()
  return alerts.filter(({ key }) => {
    // A key ends in # and a number for how often it was sent before.
    const occurrence = key.replace(/#\d+$/, '')
    if (seen.has(occurrence)) return false
    seen.add(occurrence)
    return true
  })
}

/**
 * `alerts` without the earlier one of a time block that alerted a second time
 * since, which would still say that it starts in a day.
 */
export const withoutOutdone = (alerts: Alert[]): Alert[] =>
  alerts.filter(
    (a) => !a.of || !alerts.some((b) => b.of === a.of && b.at > a.at),
  )

/**
 * The notifications to show for `alerts`: one each, but a single one for a
 * whole row of missed ones, such as when a computer wakes after a day.
 */
export function notifications(alerts: Alert[], now: number): Alert[] {
  const once = withoutOutdone(withoutRepeats(alerts))
  const missed = once.filter((a) => a.at < now - MISSED_MS)
  if (missed.length <= ONE_BY_ONE) return once
  const names = [...new Set(missed.map((a) => a.entry.title))]
  const more = names.length - NAMED
  const title = `You missed ${missed.length} alerts`
  return [
    {
      key: 'missed',
      title,
      body:
        names.slice(0, NAMED).join(', ') +
        (more > 0 ? ` and ${more} more` : ''),
      at: now,
      entry: { title },
    },
    ...once.filter((a) => a.at >= now - MISSED_MS),
  ]
}
