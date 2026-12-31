import type { Checklist, DayChecks, TimeBlock } from '../calendar/types'
import { ChecklistRow } from './ChecklistRow'
import { HABITS, itemsOn, listsOn } from './checklist'

interface Props {
  checklists: Checklist[]
  checks: DayChecks[]
  blocks: TimeBlock[]
  /** Today, as a local date (2026-12-18). */
  day: string
  /** Opens the Checklists tab on today. */
  onOpen: () => void
}

/**
 * Today's checklists in one row each, with how many items are done and
 * what is left, for the Today view. Lists with nothing on them today are
 * left out, and so are the habits, which are there themselves.
 */
export function ChecklistSummary({
  checklists,
  checks,
  blocks,
  day,
  onOpen,
}: Props) {
  const lists = listsOn(checklists, day, blocks).filter(
    (list) => list.id !== HABITS && itemsOn(list, day, checks).length > 0,
  )
  if (lists.length === 0) return null

  return (
    <section aria-labelledby="today-checklists">
      <h2 className="section-title" id="today-checklists">
        Checklists
      </h2>
      <ul className="agenda">
        {lists.map((list) => (
          <ChecklistRow
            key={list.id}
            list={list}
            checks={checks}
            blocks={blocks}
            day={day}
            onOpen={onOpen}
          />
        ))}
      </ul>
    </section>
  )
}
