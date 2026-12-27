import type { Checklist, DayChecks } from '../calendar/types'
import { AvoidTile } from './AvoidTile'
import { AVOID, isListed } from './checklist'

/** Things to avoid on the Today view, with the days since each happened. */
export function AvoidToday({
  checklists,
  checks,
  day,
  onHappened,
}: {
  checklists: Checklist[]
  checks: DayChecks[]
  /** Today, as a local date (2026-12-18). */
  day: string
  onHappened: (item: string) => void
}) {
  const list = checklists.find((x) => x.id === AVOID)
  const items = list?.items.filter((x) => isListed(x, day)) ?? []
  if (items.length === 0) return null
  return (
    <section aria-labelledby="today-avoid">
      <h2 className="section-title" id="today-avoid">
        Days since
      </h2>
      <ul className="habits">
        {items.map((item) => (
          <AvoidTile
            key={item.id}
            item={item}
            checks={checks}
            day={day}
            today={day}
            onHappened={onHappened}
          />
        ))}
      </ul>
    </section>
  )
}
