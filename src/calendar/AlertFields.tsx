import { UNITS, type BeforeDraft, type OnDraft, type Unit } from './alertTimes'
import { daysBeforeLabel } from './allDay'
import { TimeField } from './TimeField'

const capital = (text: string) => text.replace(/^./, (x) => x.toUpperCase())

/** `drafts` with the one at `i` changed. */
const withAt = <T,>(drafts: T[], i: number, change: Partial<T>) =>
  drafts.map((x, j) => (j === i ? { ...x, ...change } : x))

/** When a time block alerts before it starts, and once more before that. */
export function AlertsBefore({
  drafts,
  onChange,
}: {
  drafts: BeforeDraft[]
  onChange: (drafts: BeforeDraft[]) => void
}) {
  return (
    <fieldset className="field">
      <legend>Notify me</legend>
      {drafts.map(({ count, unit }, i) =>
        // The second is asked for once there is a first.
        i > 0 && !count && !drafts[0].count ? null : (
          <p className="sentence" key={i}>
            {i > 0 && 'and'}
            <input
              type="number"
              min="0"
              inputMode="numeric"
              aria-label={
                i === 0 ? 'How long before it starts' : 'How long before, also'
              }
              value={count}
              onChange={(e) =>
                onChange(withAt(drafts, i, { count: e.target.value }))
              }
              placeholder="–"
            />
            <select
              aria-label={i === 0 ? 'Of what' : 'Of what, also'}
              value={unit}
              onChange={(e) =>
                onChange(withAt(drafts, i, { unit: e.target.value as Unit }))
              }
            >
              {Object.keys(UNITS).map((x) => (
                <option key={x} value={x}>
                  {Number(count) === 1 ? x : `${x}s`}
                </option>
              ))}
            </select>
            {i === 0 ? 'before it starts' : 'before'}
          </p>
        ),
      )}
      <small className="field-hint">Leave it empty for no alert.</small>
    </fieldset>
  )
}

/** The days before it that an all-day block can alert, to pick from. */
const DAYS_BEFORE = [0, 1, 2, 3, 7]

/** The days and times an all-day block alerts on, up to two. */
export function AlertsOn({
  drafts,
  onChange,
}: {
  drafts: OnDraft[]
  onChange: (drafts: OnDraft[]) => void
}) {
  return (
    <fieldset className="field">
      <legend>Notify me</legend>
      {drafts.map(({ days, time }, i) => {
        if (i > 0 && !days && !drafts[0].days) return null
        const options = [...new Set([...DAYS_BEFORE, Number(days)])].sort(
          (a, b) => a - b,
        )
        return (
          <div className="sentence" key={i}>
            <select
              aria-label={i === 0 ? 'Which day' : 'Which day, also'}
              value={days}
              onChange={(e) =>
                onChange(withAt(drafts, i, { days: e.target.value }))
              }
            >
              <option value="">{i === 0 ? 'Never' : 'Only then'}</option>
              {options.map((n) => (
                <option key={n} value={n}>
                  {i === 0
                    ? capital(daysBeforeLabel(n))
                    : `And ${daysBeforeLabel(n)}`}
                </option>
              ))}
            </select>
            {days && (
              <>
                at
                <TimeField
                  label={i === 0 ? 'Notify me, time' : 'Notify me also, time'}
                  value={time}
                  onChange={(t) => onChange(withAt(drafts, i, { time: t }))}
                />
              </>
            )}
          </div>
        )
      })}
    </fieldset>
  )
}
