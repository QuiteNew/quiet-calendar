import type { ComponentProps } from 'react'
import { BackupSettings } from './calendar/BackupSettings'
import { NotificationToggle } from './notifications/NotificationToggle'
import { PalettePicker } from './PalettePicker'
import { SyncSettings } from './sync/SyncSettings'

interface Props {
  notifications: ComponentProps<typeof NotificationToggle>
  sync: ComponentProps<typeof SyncSettings>
  backup: ComponentProps<typeof BackupSettings>
}

/** Everything that isn't the calendar itself, one glass card per topic. */
export function Settings({ notifications, sync, backup }: Props) {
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

      <section className="card" aria-labelledby="settings-colour">
        <h2 id="settings-colour">Colour</h2>
        <p className="card-note">
          Light or dark still follows the system. This picks the colour around
          it.
        </p>
        <PalettePicker labelledBy="settings-colour" />
      </section>

      <section className="card" aria-labelledby="settings-sync">
        <h2 id="settings-sync">Sync</h2>
        <SyncSettings {...sync} />
      </section>

      <section className="card" aria-labelledby="settings-backup">
        <h2 id="settings-backup">Backup</h2>
        <BackupSettings {...backup} />
      </section>
    </div>
  )
}
