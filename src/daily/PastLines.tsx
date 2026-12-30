import { useState } from 'react'
import type { DayChecks } from '../calendar/types'
import { longDate, longDateAndYear } from '../checklists/dayNames'
import { daysToShow, lineOn } from './dayLine'
import { LineField } from './LineField'

/** How many days show at first, and are added at a time. */
const PAGE = 50

/** `days`, the latest first, with `day` in its place among them. */
const withDay = (days: string[], day?: string) =>
  day ? [...new Set([...days, day])].sort().reverse() : days

/** Every line written so far, to search, read again and change. */
export function PastLines({
  checks,
  day: today,
  asked,
  onText,
  onClose,
}: {
  checks: DayChecks[]
  /** Today, as a local date (2026-12-18). */
  day: string
  /** An earlier day to write about, listed with or without a line. */
  asked?: string
  onText: (day: string, text: string) => void
  onClose: () => void
}) {
  // The days stay as they were found, so that one doesn't vanish from under
  // the cursor when its line is emptied or no longer fits the search.
  const [found, setFound] = useState(() => ({
    query: '',
    days: withDay(daysToShow(checks, today, ''), asked),
  }))
  const [shown, setShown] = useState(PAGE)

  return (
    <div className="all-lines">
      <h2 className="sheet-title">Your lines</h2>
      <input
        type="search"
        placeholder="Search your lines"
        aria-label="Search your lines"
        value={found.query}
        onChange={(e) => {
          const query = e.target.value
          setFound({ query, days: daysToShow(checks, today, query) })
          setShown(PAGE)
        }}
      />
      {found.days.length === 0 ? (
        <p className="list-empty">Nothing matches that search.</p>
      ) : (
        <ul className="past-lines">
          {found.days.slice(0, shown).map((day) => {
            const date =
              day.slice(0, 4) === today.slice(0, 4)
                ? longDate(day)
                : longDateAndYear(day)
            return (
              <li key={day}>
                <span className="past-line-day">{date}</span>
                <LineField
                  label={date}
                  text={lineOn(checks, day)}
                  placeholder="Nothing written"
                  first={day === asked}
                  onText={(text) => onText(day, text)}
                />
              </li>
            )
          })}
        </ul>
      )}
      {found.days.length > shown && (
        <button onClick={() => setShown(shown + PAGE)}>Show more</button>
      )}
      <footer className="form-actions">
        <button className="push-right" onClick={onClose}>
          Close
        </button>
      </footer>
    </div>
  )
}
