import type { Checklist, ChecklistItem, DayChecks } from '../calendar/types'
import { AvoidTile } from './AvoidTile'
import { AVOID, isListed } from './checklist'

interface Props {
  checklists: Checklist[]
  checks: DayChecks[]
  /** The day shown, and today. */
  day: string
  today: string
  onNew: () => void
  onEdit: (item: ChecklistItem) => void
  /** Notes that it happened on the day shown, or takes that back. */
  onHappened: (item: string) => void
}

/** Things to avoid, each with the days since it last happened. */
export function AvoidCard({
  checklists,
  checks,
  day,
  today,
  onNew,
  ...rest
}: Props) {
  const list = checklists.find((x) => x.id === AVOID)
  const items = list?.items.filter((x) => isListed(x, day)) ?? []
  return (
    <section className="card checklist" aria-labelledby="avoid-title">
      <h2 id="avoid-title">Days since</h2>
      {items.length === 0 ? (
        <p className="card-note">
          Things you would rather not do, such as smoking or a late coffee. Each
          counts the days since it last happened.
        </p>
      ) : (
        <ul className="habits">
          {items.map((item) => (
            <AvoidTile
              key={item.id}
              item={item}
              checks={checks}
              day={day}
              today={today}
              {...rest}
            />
          ))}
        </ul>
      )}
      <div className="checklist-all">
        <button onClick={onNew}>New thing to avoid</button>
      </div>
    </section>
  )
}
