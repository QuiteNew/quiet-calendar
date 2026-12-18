import { Icon } from '../Icon'
import type { Checklist, DayChecks, TimeBlock } from '../calendar/types'
import { isDone, itemsOn, listsOn } from './checklist'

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
 * Today's checklists in one line each, with how many items are done, for
 * the Today view. Lists with nothing on them today are left out.
 */
export function ChecklistSummary({
  checklists,
  checks,
  blocks,
  day,
  onOpen,
}: Props) {
  const lists = listsOn(checklists, day, blocks)
    .map((list) => {
      const items = itemsOn(list, day)
      const done = items.filter((x) => isDone(list, checks, x, day)).length
      return { list, done, total: items.length }
    })
    .filter((x) => x.total > 0)
  if (lists.length === 0) return null

  return (
    <section aria-labelledby="today-checklists">
      <h2 className="section-title" id="today-checklists">
        Checklists
      </h2>
      <ul className="agenda">
        {lists.map(({ list, done, total }) => (
          <li key={list.id}>
            <button className="agenda-row checklist-summary" onClick={onOpen}>
              <span className="check-title">{list.title}</span>
              <span className="checklist-summary-count">
                {done === total ? 'All done' : `${done} of ${total} done`}
              </span>
              <Icon name="right" />
            </button>
          </li>
        ))}
      </ul>
    </section>
  )
}
