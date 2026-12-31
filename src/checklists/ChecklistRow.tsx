import { Icon } from '../Icon'
import type { Checklist, DayChecks, TimeBlock } from '../calendar/types'
import { isDone, itemsOn, spanOn } from './checklist'

/** A checklist in one row: how many of its items are done, and what is left. */
export function ChecklistRow({
  list,
  checks,
  blocks,
  day,
  onOpen,
}: {
  list: Checklist
  checks: DayChecks[]
  blocks: TimeBlock[]
  day: string
  onOpen: () => void
}) {
  const items = itemsOn(list, day, checks)
  const first = spanOn(list, day, blocks)?.first ?? day
  const left = items.filter((x) => !isDone(list, checks, x, first))
  if (items.length === 0) return null
  return (
    <li>
      <button className="agenda-row checklist-summary" onClick={onOpen}>
        <span className="checklist-summary-title">
          <span className="check-title">{list.title}</span>
          {left.length > 0 && (
            <span className="checklist-summary-left">
              Left: {left.map((x) => x.title).join(', ')}
            </span>
          )}
        </span>
        <span className="checklist-summary-count">
          {left.length === 0
            ? 'All done'
            : `${items.length - left.length} of ${items.length} done`}
        </span>
        <Icon name="right" />
      </button>
    </li>
  )
}
