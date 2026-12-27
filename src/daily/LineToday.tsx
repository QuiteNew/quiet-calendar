import { useState } from 'react'
import { Sheet } from '../Sheet'
import type { DayChecks } from '../calendar/types'
import { longDate } from '../checklists/dayNames'
import { lineOn, linesBefore } from './dayLine'
import { LineField } from './LineField'
import { PastLines } from './PastLines'

/** How many earlier lines show under today's. */
const EARLIER = 3

/** One line about today, with the last few days' under it. */
export function LineToday({
  checks,
  day,
  onText,
}: {
  checks: DayChecks[]
  /** Today, as a local date (2026-12-18). */
  day: string
  onText: (day: string, text: string) => void
}) {
  const [looking, setLooking] = useState(false)
  const earlier = linesBefore(checks, day)
  return (
    <section className="day-line" aria-labelledby="day-line">
      <h2 id="day-line">One line about today</h2>
      <LineField
        label="One line about today"
        text={lineOn(checks, day)}
        placeholder="What is worth remembering?"
        onText={(text) => onText(day, text)}
      />
      {earlier.length > 0 && (
        <ul className="past-lines" aria-label="The days before">
          {earlier.slice(0, EARLIER).map((x) => (
            <li key={x.day}>
              <span className="past-line-day">{longDate(x.day)}</span>
              <span>{x.text}</span>
            </li>
          ))}
        </ul>
      )}
      <button className="all-lines-open" onClick={() => setLooking(true)}>
        {earlier.length > 0 ? 'All your lines' : 'Write one for yesterday'}
      </button>
      <Sheet
        open={looking}
        onClose={() => setLooking(false)}
        label="Your lines"
      >
        <PastLines
          checks={checks}
          day={day}
          onText={onText}
          onClose={() => setLooking(false)}
        />
      </Sheet>
    </section>
  )
}
