import { TimeField } from '../calendar/TimeField'

/** When the reminder comes until another time is picked. */
const USUAL_TIME = '21:00'

/** Whether to be reminded in the evening to write the line about the day. */
export function LineSettings({
  remindAt,
  onChange,
}: {
  /** The time of day of the reminder, or nothing when it is off. */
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
              Remind me to write it
              <small>
                One notification a day, only while there is nothing written yet.
              </small>
            </span>
          </label>
        </li>
      </ul>
      {remindAt && (
        <div className="field streak-time">
          <span>Remind me at</span>
          <TimeField
            label="Remind me at"
            value={remindAt}
            onChange={onChange}
          />
        </div>
      )}
      <p className="card-note">The same on all your synced devices.</p>
    </>
  )
}
