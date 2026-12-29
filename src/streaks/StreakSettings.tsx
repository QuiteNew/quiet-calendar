import { TimeField } from '../calendar/TimeField'

/** When the warning comes until another time is picked. */
const USUAL_TIME = '20:00'

/** Whether to be warned before a streak is lost, and what ends one. */
export function StreakSettings({
  remindAt,
  onChange,
  freeMiss,
  onFreeMiss,
}: {
  /** The time of day of the warning, or nothing when it is off. */
  remindAt?: string
  onChange: (remindAt: string | undefined) => void
  /** Whether the first miss of a month doesn't end a streak. */
  freeMiss: boolean
  onFreeMiss: (on: boolean) => void
}) {
  return (
    <>
      <ul className="import-parts">
        <li>
          <label>
            <input
              type="checkbox"
              checked={!!remindAt}
              onChange={(e) =>
                onChange(e.target.checked ? USUAL_TIME : undefined)
              }
            />
            <span>
              Warn me before I lose a streak
              <small>
                One notification a day, only when a streak would end with it.
              </small>
            </span>
          </label>
        </li>
        <li>
          <label>
            <input
              type="checkbox"
              checked={freeMiss}
              onChange={(e) => onFreeMiss(e.target.checked)}
            />
            <span>
              One free miss a month
              <small>
                The first day you miss in a month doesn’t end a streak, the
                second does. Every streak has its own, from this month on.
              </small>
            </span>
          </label>
        </li>
      </ul>
      {remindAt && (
        <div className="field streak-time">
          <span>Warn me at</span>
          <TimeField label="Warn me at" value={remindAt} onChange={onChange} />
        </div>
      )}
      <p className="card-note">
        It counts habits, checklists and the time blocks that keep a streak.
        Each can be left out in its own sheet. A time block that comes less than
        once a week has no free miss. These settings are the same on all your
        synced devices.
      </p>
    </>
  )
}
