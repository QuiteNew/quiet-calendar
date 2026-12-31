import { useMemo } from 'react'
import type { Checklist, DayChecks, TimeBlock } from '../calendar/types'
import { keptLists } from '../streaks/streaks'
import { LookBack } from './LookBack'
import { yearShares, yearToReview } from './year'

/**
 * On the Today page as a year ends and the next one begins, the way to look
 * back on it. Left out when nothing was ticked in it.
 */
export function YearLink({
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
  onOpen: (year: number) => void
}) {
  const year = yearToReview(today)
  const total = useMemo(() => {
    if (year === undefined) return null
    const lists = [...checklists, ...keptLists(blocks, today)]
    return yearShares(lists, checks, blocks, year, today).total
  }, [checklists, checks, blocks, year, today])
  if (year === undefined || !total?.done) return null
  return (
    <LookBack on={String(year)} total={total} onOpen={() => onOpen(year)} />
  )
}
