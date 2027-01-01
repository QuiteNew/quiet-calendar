import { formatTime } from './dates'
import { nextFree, overlapLabel, overlapsOf, type Draft } from './overlaps'
import { isRepeating } from './recurrence'
import type { TimeBlock } from './types'

/** What a time block being filled in runs into, and the next free time. */
export function OverlapNote({
  draft,
  others,
  onMove,
}: {
  draft: Draft
  others: TimeBlock[]
  /** Starts it at another time of the same day instead. */
  onMove: (start: Date) => void
}) {
  const now = new Date()
  const repeating = isRepeating(draft)
  const found = overlapsOf(draft, others, now)
  const free =
    found.length > 0 && !repeating ? nextFree(draft, others, now) : null
  // Always there, so a screen reader says what appears in it.
  return (
    <div role="status">
      {found.length > 0 && (
        <div className="overlaps">
          <p>{overlapLabel(found, repeating)}</p>
          {free && (
            <button
              type="button"
              onClick={(e) => {
                // It is gone once nothing overlaps, so focus goes to the day
                // and time it changed.
                e.currentTarget
                  .closest('.block-times')
                  ?.querySelector<HTMLElement>('button')
                  ?.focus()
                onMove(free)
              }}
            >
              Move to {formatTime(free)}
            </button>
          )}
        </div>
      )}
    </div>
  )
}
