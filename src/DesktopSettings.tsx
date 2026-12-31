import { useEffect, useState } from 'react'
import { dayKey, shortDay } from './calendar/dates'
import type { Desktop, DesktopChoices } from './desktop'

/** What the desktop app does by itself, each to be switched off. */
export function DesktopSettings({ app }: { app: Desktop }) {
  const [choices, setChoices] = useState<DesktopChoices | null>(null)

  useEffect(() => {
    app
      .choices()
      .then(setChoices)
      .catch(() => {})
  }, [app])

  if (!choices) return null
  // What the app answers is what is ticked, also when it couldn't change it.
  const choose = (change: Parameters<Desktop['choose']>[0]) =>
    app
      .choose(change)
      .then(setChoices)
      .catch(() => {})

  const { lastCopy } = choices
  const newest =
    lastCopy &&
    ` The newest is from ${lastCopy === dayKey(new Date()) ? 'today' : shortDay(lastCopy)}.`

  return (
    <>
      <ul className="import-parts">
        <li>
          <label>
            <input
              type="checkbox"
              checked={choices.keepRunning}
              onChange={(e) => choose({ keepRunning: e.target.checked })}
            />
            <span>
              Keep running when the window is closed
              <small>
                Reminders keep arriving. The icon by the clock opens the window
                again or quits the app.
              </small>
            </span>
          </label>
        </li>
        {choices.startAtLogin !== null && (
          <li>
            <label>
              <input
                type="checkbox"
                checked={choices.startAtLogin}
                onChange={(e) => choose({ startAtLogin: e.target.checked })}
              />
              <span>
                Start when you sign in to the computer
                <small>
                  It starts by the clock, without opening the window.
                </small>
              </span>
            </label>
          </li>
        )}
        <li>
          <label>
            <input
              type="checkbox"
              checked={choices.dailyCopy}
              onChange={(e) => choose({ dailyCopy: e.target.checked })}
            />
            <span>
              Save a copy of the calendar each day
              <small>
                The last 14 stay on this computer.{newest} To go back to one,
                bring it in under Backup.
              </small>
            </span>
          </label>
        </li>
      </ul>
      {lastCopy && (
        <div className="sync-actions">
          <button onClick={() => void app.showCopies().catch(() => {})}>
            Show the copies
          </button>
        </div>
      )}
    </>
  )
}
