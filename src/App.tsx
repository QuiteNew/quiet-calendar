import { useState } from 'react'
import { EntryForm, type Editing } from './calendar/EntryForm'
import { WeekView } from './calendar/WeekView'
import { addDays, startOfWeek } from './calendar/dates'
import { useCalendarData } from './calendar/useCalendarData'
import { DueBanner } from './notifications/DueBanner'
import { NotificationToggle } from './notifications/NotificationToggle'
import { useReminderNotifications } from './notifications/useReminderNotifications'

function App() {
  const [weekStart, setWeekStart] = useState(() => startOfWeek(new Date()))
  const calendar = useCalendarData()
  const [editing, setEditing] = useState<Editing | null>(null)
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

  return (
    <main>
      <header className="toolbar">
        <h1>Quiet Calendar</h1>
        <nav>
          <button onClick={() => setWeekStart((w) => addDays(w, -7))}>
            ‹ Previous
          </button>
          <button onClick={() => setWeekStart(startOfWeek(new Date()))}>
            Today
          </button>
          <button onClick={() => setWeekStart((w) => addDays(w, 7))}>
            Next ›
          </button>
        </nav>
        <span className="range">{range}</span>
        <NotificationToggle />
      </header>

      <DueBanner due={notifications.due} onDismiss={notifications.dismiss} />

      <EntryForm
        key={editing ? editing.entry.id : 'new'}
        editing={editing}
        onAddReminder={calendar.addReminder}
        onAddBlock={calendar.addBlock}
        onUpdateReminder={calendar.updateReminder}
        onUpdateBlock={calendar.updateBlock}
        onDoneEditing={() => setEditing(null)}
      />

      <WeekView
        weekStart={weekStart}
        reminders={calendar.reminders}
        blocks={calendar.blocks}
        onRemoveReminder={(id) => {
          if (editing?.entry.id === id) setEditing(null)
          calendar.removeReminder(id)
        }}
        onRemoveBlock={(id) => {
          if (editing?.entry.id === id) setEditing(null)
          calendar.removeBlock(id)
        }}
        onEditReminder={(entry) => setEditing({ kind: 'reminder', entry })}
        onEditBlock={(entry) => setEditing({ kind: 'block', entry })}
      />
    </main>
  )
}

export default App
