import { useEffect, useState } from 'react'
import type { Desktop, DesktopChoices } from './desktop'

/** Whether the desktop app stays in the tray, and starts with the computer. */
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
  const choose = (change: Partial<DesktopChoices>) =>
    app
      .choose(change)
      .then(setChoices)
      .catch(() => {})

  return (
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
              <small>It starts by the clock, without opening the window.</small>
            </span>
          </label>
        </li>
      )}
    </ul>
  )
}
