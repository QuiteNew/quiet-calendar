import { TimeField } from '../calendar/TimeField'

/** When the warning comes until another time is picked. */
const USUAL_TIME = '20:00'

/** Whether to be warned before a streak is lost, and when. */
export function StreakSettings({
  remindAt,
  onChange,
}: {
  /** The time of day of the warning, or nothing when it is off. */
  remindAt?: string
  onChange: (remindAt: string | undefined) => void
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
      </ul>
      {remindAt && (
        <div className="field streak-time">
          <span>Warn me at</span>
          <TimeField label="Warn me at" value={remindAt} onChange={onChange} />
        </div>
      )}
      <p className="card-note">
        It counts habits, checklists and the time blocks that keep a streak.
        Each can be left out in its own sheet. This setting is the same on all
        your synced devices.
      </p>
    </>
  )
}
