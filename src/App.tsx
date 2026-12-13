import { useState } from 'react'
import { EntryForm } from './calendar/EntryForm'
import { WeekView } from './calendar/WeekView'
import { addDays, startOfWeek } from './calendar/dates'
import { useCalendarData } from './calendar/useCalendarData'
import { DueBanner } from './notifications/DueBanner'
import { NotificationToggle } from './notifications/NotificationToggle'
import { useReminderNotifications } from './notifications/useReminderNotifications'

function App() {
  const [weekStart, setWeekStart] = useState(() => startOfWeek(new Date()))
  const calendar = useCalendarData()
  const notifications = useReminderNotifications(
    calendar.reminders,
    calendar.markRemindersNotified,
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
        onAddReminder={calendar.addReminder}
        onAddBlock={calendar.addBlock}
      />

      <WeekView
        weekStart={weekStart}
        reminders={calendar.reminders}
        blocks={calendar.blocks}
        onRemoveReminder={calendar.removeReminder}
        onRemoveBlock={calendar.removeBlock}
      />
    </main>
  )
}

export default App
