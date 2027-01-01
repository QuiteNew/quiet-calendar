import { useState, type ComponentProps } from 'react'
import { BackupSettings } from './calendar/BackupSettings'
import { RecentlyDeleted } from './calendar/RecentlyDeleted'
import { desktop } from './desktop'
import { LineSettings } from './daily/LineSettings'
import { DesktopSettings } from './DesktopSettings'
import { NotificationToggle } from './notifications/NotificationToggle'
import { PalettePicker, ThemePicker } from './PalettePicker'
import { StorageSettings } from './StorageSettings'
import { TimeZoneSettings } from './TimeZoneSettings'
import { SyncSettings } from './sync/SyncSettings'
import { StreakSettings } from './streaks/StreakSettings'
import { PHONE_QUERY, useMediaQuery } from './useMediaQuery'
import {
  chooseWeekNumbers,
  chooseWeekStart,
  savedWeekNumbers,
  savedWeekStart,
  type WeekStart,
} from './weekStart'

interface Props {
  notifications: ComponentProps<typeof NotificationToggle>
  streaks: ComponentProps<typeof StreakSettings>
  line: ComponentProps<typeof LineSettings>
  sync: ComponentProps<typeof SyncSettings>
  backup: Omit<ComponentProps<typeof BackupSettings>, 'onSettingsApplied'>
  deleted: Pick<ComponentProps<typeof RecentlyDeleted>, 'onPutBack' | 'onEmpty'>
  timeZone: ComponentProps<typeof TimeZoneSettings>
  /** Called after how weeks are shown changed, to redraw the calendar. */
  onWeeks: () => void
}

/** Monday or Sunday, as one segmented choice. */
function WeekStartPicker({ onChange }: { onChange: () => void }) {
  const [current, setCurrent] = useState(savedWeekStart)
  const pick = (day: WeekStart) => {
    chooseWeekStart(day)
    setCurrent(day)
    onChange()
  }
  return (
    <fieldset className="segmented theme-picker">
      <legend className="visually-hidden">Weeks start on</legend>
      <label>
        <input
          type="radio"
          name="week-start"
          checked={current === 'monday'}
          onChange={() => pick('monday')}
        />
        Monday
      </label>
      <label>
        <input
          type="radio"
          name="week-start"
          checked={current === 'sunday'}
          onChange={() => pick('sunday')}
        />
        Sunday
      </label>
    </fieldset>
  )
}

function WeekNumbers({ onChange }: { onChange: () => void }) {
  const [on, setOn] = useState(savedWeekNumbers)
  return (
    <ul className="import-parts">
      <li>
        <label>
          <input
            type="checkbox"
            checked={on}
            onChange={(e) => {
              chooseWeekNumbers(e.target.checked)
              setOn(e.target.checked)
              onChange()
            }}
          />
          <span>
            Show the number of the week
            <small>
              Week 1 is the one with the first Thursday of the year.
            </small>
          </span>
        </label>
      </li>
    </ul>
  )
}

/** Everything that isn't the calendar itself, one glass card per topic. */
export function Settings({
  notifications,
  streaks,
  line,
  sync,
  backup,
  deleted,
  timeZone,
  onWeeks,
}: Props) {
  const phone = useMediaQuery(PHONE_QUERY)
  // Settings brought in from a backup: the pickers start over to show them.
  const [applied, setApplied] = useState(0)
  return (
    <div className="settings">
      <section className="card" aria-labelledby="settings-notifications">
        <h2 id="settings-notifications">Notifications</h2>
        <p className="card-note">
          Reminders and time block alerts show up as system notifications once
          they are allowed, and in a banner at the top of the calendar either
          way.
        </p>
        <NotificationToggle {...notifications} />
      </section>

      <section className="card" aria-labelledby="settings-streaks">
        <h2 id="settings-streaks">Streaks</h2>
        <StreakSettings {...streaks} />
      </section>

      <section className="card" aria-labelledby="settings-line">
        <h2 id="settings-line">One line about today</h2>
        <LineSettings {...line} />
      </section>

      {desktop && (
        <section className="card" aria-labelledby="settings-desktop">
          <h2 id="settings-desktop">Desktop app</h2>
          <DesktopSettings app={desktop} />
        </section>
      )}

      <section className="card" aria-labelledby="settings-colour">
        <h2 id="settings-colour">Colour</h2>
        <p className="card-note">
          Light or dark follows the system unless you pick one, and the colour
          below is used in both.
        </p>
        <ThemePicker key={`theme-${applied}`} />
        <PalettePicker
          key={`palette-${applied}`}
          labelledBy="settings-colour"
        />
      </section>

      <section className="card" aria-labelledby="settings-week">
        <h2 id="settings-week">Week</h2>
        <p className="card-note">
          The day the week, the month and the repeat days start on.
        </p>
        <WeekStartPicker key={applied} onChange={onWeeks} />
        <WeekNumbers key={`numbers-${applied}`} onChange={onWeeks} />
      </section>

      <section className="card" aria-labelledby="settings-time-zone">
        <h2 id="settings-time-zone">Time zone</h2>
        <TimeZoneSettings key={applied} {...timeZone} />
      </section>

      <section className="card" aria-labelledby="settings-sync">
        <h2 id="settings-sync">Sync</h2>
        <SyncSettings key={applied} {...sync} />
      </section>

      <section className="card" aria-labelledby="settings-backup">
        <h2 id="settings-backup">Backup</h2>
        <BackupSettings
          {...backup}
          onSettingsApplied={() => {
            setApplied((n) => n + 1)
            onWeeks()
            timeZone.onChange()
          }}
        />
      </section>

      <section className="card" aria-labelledby="settings-deleted">
        <h2 id="settings-deleted">Recently deleted</h2>
        <RecentlyDeleted
          data={backup.data}
          clock={timeZone.clock}
          {...deleted}
        />
      </section>

      <section className="card" aria-labelledby="settings-device">
        <h2 id="settings-device">This device</h2>
        <StorageSettings data={backup.data} />
      </section>

      {!phone && (
        <section className="card" aria-labelledby="settings-keys">
          <h2 id="settings-keys">Keyboard</h2>
          <dl className="shortcuts">
            <dt>
              <kbd>N</kbd>
            </dt>
            <dd>New entry, or a new checklist on the Checklists tab</dd>
            <dt>
              <kbd>T</kbd>
            </dt>
            <dd>Back to today in the week, month or checklists</dd>
            <dt>
              <kbd>G</kbd>
            </dt>
            <dd>Go to a date in the week, month or checklists</dd>
            <dt>
              <kbd>←</kbd> <kbd>→</kbd>
            </dt>
            <dd>Previous or next week, month or checklist day</dd>
            <dt>
              <kbd>1</kbd> to <kbd>6</kbd>
            </dt>
            <dd>Today, Week, Month, List, Checklists, Settings</dd>
            <dt>
              <kbd>[</kbd> <kbd>]</kbd>
            </dt>
            <dd>Previous or next view on the Checklists tab</dd>
            <dt>
              <kbd>/</kbd>
            </dt>
            <dd>Search in the list</dd>
            <dt>Arrow keys</dt>
            <dd>Move the picked day while the month grid has focus</dd>
            <dt>
              <kbd>Alt</kbd> + arrows
            </dt>
            <dd>
              Move the focused block or reminder by a quarter hour or a day
            </dd>
            <dt>
              <kbd>Alt</kbd> + <kbd>Shift</kbd> + <kbd>↑</kbd> <kbd>↓</kbd>
            </dt>
            <dd>Make the focused time block end earlier or later</dd>
            <dt>
              <kbd>Delete</kbd>
            </dt>
            <dd>Delete the focused entry in the week</dd>
          </dl>
        </section>
      )}
    </div>
  )
}
