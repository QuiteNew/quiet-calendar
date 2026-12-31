import { useMemo } from 'react'
import type { Checklist, DayChecks, TimeBlock } from '../calendar/types'
import { LookBack } from './LookBack'
import { weekReview, weekToReview } from './week'

/**
 * On the Today page as a week ends and the next one begins, the way to look
 * back on it. Left out when that week has nothing to show.
 */
export function WeekLink({
  checklists,
  checks,
  blocks,
  today,
  onOpen,
}: {
  checklists: Checklist[]
  checks: DayChecks[]
  blocks: TimeBlock[]
  today: string
  /** Opens the week that `day` is in. */
  onOpen: (day: string) => void
}) {
  const day = weekToReview(today)
  const week = useMemo(
    () => (day ? weekReview(checklists, checks, blocks, day, today) : null),
    [checklists, checks, blocks, day, today],
  )
  if (!day || !week) return null
  const { total, notes, energy } = week
  if (total.counted === 0 && notes.length === 0 && !energy) return null
  return (
    <LookBack
      on={day === today ? 'this week' : 'last week'}
      total={total}
      onOpen={() => onOpen(day)}
    />
  )
}
