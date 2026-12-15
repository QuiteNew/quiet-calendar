import { useState } from 'react'
import { BackupPanel } from './calendar/BackupPanel'
import { EntryForm, type Editing } from './calendar/EntryForm'
import { ListView } from './calendar/ListView'
import { WeekView } from './calendar/WeekView'
import { addDays, startOfWeek } from './calendar/dates'
import type { Reminder, TimeBlock } from './calendar/types'
import { useCalendarData } from './calendar/useCalendarData'
import { DueBanner } from './notifications/DueBanner'
import { NotificationToggle } from './notifications/NotificationToggle'
import { useNativeNotifications } from './notifications/useNativeNotifications'
import { usePushSubscription } from './notifications/usePushSubscription'
import { useReminderNotifications } from './notifications/useReminderNotifications'
import { SyncPanel } from './sync/SyncPanel'
import { usePhoneServer } from './sync/usePhoneServer'
import { useSync } from './sync/useSync'
import { PHONE_QUERY, useMediaQuery } from './useMediaQuery'

type View = 'week' | 'list'

function App() {
  const [view, setView] = useState<View>('week')
  const [weekStart, setWeekStart] = useState(() => startOfWeek(new Date()))
  const [todayPresses, setTodayPresses] = useState(0)
  const calendar = useCalendarData()
  const [editing, setEditing] = useState<Editing | null>(null)
  // On a phone the form stays folded away until it is needed.
  const phone = useMediaQuery(PHONE_QUERY)
  const [formOpen, setFormOpen] = useState(false)
  const showForm = !phone || formOpen || editing !== null
  const nativeNotifications = useNativeNotifications(
    calendar.reminders,
    calendar.blocks,
  )
  const sync = useSync(calendar.data, calendar.updateAll)
  const push = usePushSubscription(sync.serverUrl, sync.token)
  const phoneServer = usePhoneServer(sync.serverUrl, sync.token)
  const notifications = useReminderNotifications(
    calendar.reminders,
    calendar.blocks,
  )

  const weekEnd = addDays(weekStart, 6)
  const range = `${weekStart.toLocaleDateString(undefined, {
    day: 'numeric',
    month: 'short',
  })} – ${weekEnd.toLocaleDateString(undefined, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  })}`

  // Shared by the week and list views.
  const entryActions = {
    reminders: calendar.reminders,
    blocks: calendar.blocks,
    onRemoveReminder: (id: string) => {
      if (editing?.entry.id === id) setEditing(null)
      calendar.removeReminder(id)
    },
    onRemoveBlock: (id: string) => {
      if (editing?.entry.id === id) setEditing(null)
      calendar.removeBlock(id)
    },
    onEditReminder: (entry: Reminder) =>
      setEditing({ kind: 'reminder', entry }),
    onEditBlock: (entry: TimeBlock) => setEditing({ kind: 'block', entry }),
  }

  return (
    <main>
      <header className="toolbar">
        <h1>Quiet Calendar</h1>
        <div className="view-switch" role="group" aria-label="View">
          <button
            aria-pressed={view === 'week'}
            onClick={() => setView('week')}
          >
            Week
          </button>
          <button
            aria-pressed={view === 'list'}
            onClick={() => setView('list')}
          >
            List
          </button>
        </div>
        {view === 'week' && (
          <>
            <nav>
              <button onClick={() => setWeekStart((w) => addDays(w, -7))}>
                ‹ Previous
              </button>
              <button
                onClick={() => {
                  setWeekStart(startOfWeek(new Date()))
                  setTodayPresses((n) => n + 1)
                }}
              >
                Today
              </button>
              <button onClick={() => setWeekStart((w) => addDays(w, 7))}>
                Next ›
              </button>
            </nav>
            <span className="range">{range}</span>
          </>
        )}
        <div className="toolbar-end">
          <BackupPanel data={calendar.data} updateAll={calendar.updateAll} />
          <SyncPanel
            status={sync.status}
            pending={sync.pending}
            serverUrl={sync.serverUrl}
            onConnect={sync.connect}
            onDisconnect={sync.disconnect}
            onSyncNow={sync.syncNow}
            phoneServer={phoneServer}
          />
          <NotificationToggle
            onGranted={() => {
              nativeNotifications.rescheduleNow()
              push.refresh()
            }}
          />
        </div>
      </header>

      <DueBanner due={notifications.due} onDismiss={notifications.dismiss} />

      {showForm ? (
        <EntryForm
          key={editing ? editing.entry.id : 'new'}
          editing={editing}
          onAddReminder={(r) => {
            calendar.addReminder(r)
            setFormOpen(false)
          }}
          onAddBlock={(b) => {
            calendar.addBlock(b)
            setFormOpen(false)
          }}
          onUpdateReminder={calendar.updateReminder}
          onUpdateBlock={calendar.updateBlock}
          onDoneEditing={() => setEditing(null)}
          onClose={phone ? () => setFormOpen(false) : undefined}
        />
      ) : (
        <button className="new-entry" onClick={() => setFormOpen(true)}>
          + New reminder or time block
        </button>
      )}

      {view === 'week' ? (
        <WeekView
          weekStart={weekStart}
          todayPresses={todayPresses}
          {...entryActions}
        />
      ) : (
        <ListView {...entryActions} />
      )}
    </main>
  )
}

export default App
