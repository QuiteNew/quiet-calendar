import { useState } from 'react'
import type { Clock } from './calendar/timeZones'
import { chooseOnTravel, savedOnTravel } from './timeZone'

/** Whether times stay as they are when the device's time zone changes. */
export function TimeZoneSettings({
  clock,
  onChange,
}: {
  clock: Clock
  onChange: () => void
}) {
  const [keep, setKeep] = useState(() => savedOnTravel() === 'keep')
  const choose = (next: boolean) => {
    chooseOnTravel(next ? 'keep' : 'move')
    setKeep(next)
    onChange()
  }
  return (
    <>
      <ul className="import-parts">
        <li>
          <label>
            <input
              type="checkbox"
              checked={keep}
              onChange={(e) => choose(e.target.checked)}
            />
            <span>
              Keep times the same when the time zone changes
              <small>
                {keep
                  ? 'A reminder at 8:00 goes off at 8:00 wherever you are.'
                  : 'Reminders and time blocks move with the time difference.'}
              </small>
            </span>
          </label>
        </li>
      </ul>
      <p className="card-note">
        This device is set to {clock.zone.replaceAll('_', ' ')}. The app goes by
        that setting and never looks up where you are.
      </p>
    </>
  )
}
