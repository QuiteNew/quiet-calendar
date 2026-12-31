import { percentOf, type Share } from '../checklists/stats'
import { Icon } from '../Icon'

/** A row on the Today page that opens something to look back on. */
export function LookBack({
  on,
  total,
  onOpen,
}: {
  /** What it is, such as "this week". */
  on: string
  /** How much was done in that time. */
  total: Share
  onOpen: () => void
}) {
  return (
    <div className="agenda">
      <button className="agenda-row checklist-summary" onClick={onOpen}>
        <span className="check-title">Look back on {on}</span>
        {total.counted > 0 && (
          <span className="checklist-summary-count">
            {percentOf(total)}% done
          </span>
        )}
        <Icon name="right" />
      </button>
    </div>
  )
}
