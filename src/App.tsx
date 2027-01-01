import { useEffect, useMemo, useState } from 'react'
import type { QuickEntry } from './calendar/quickAdd'
import { SeveralForm } from './calendar/SeveralForm'
import type { Move } from './energy/lighter'
import { EntryForm, type Editing } from './calendar/EntryForm'
import { ListView } from './calendar/ListView'
import { TodayView } from './calendar/TodayView'
import { WeekView } from './calendar/WeekView'
import { DateJump } from './calendar/DateJump'
import {
  DAY_MS,
  addDays,
  dayKey,
  dayWithin,
  formatTime,
  fromDayKey,
  isSameDay,
  shortDay,
  startOfDay,
  startOfWeek,
  weekNumber,
  yearIfOther,
} from './calendar/dates'
import { MonthView } from './calendar/MonthView'
import { onceAt, onceOn, saysTheSame, type NewEntry } from './calendar/oneDay'
import type {
  ChecklistItem,
  Checklist,
  Reminder,
  TimeBlock,
} from './calendar/types'
import { useCalendarData } from './calendar/useCalendarData'
import {
  AVOID,
  HABITS,
  LINE,
  STREAKS,
  amountOn,
  blockProgress,
  doneOn,
  itemsOn,
  spanOn,
} from './checklists/checklist'
import { AvoidForm } from './checklists/AvoidForm'
import { ChecklistForm } from './checklists/ChecklistForm'
import { HabitForm } from './checklists/HabitForm'
import { ChecklistsView, type ChecklistMode } from './checklists/ChecklistsView'
import { TOP } from './daily/top'
import { stillHolds } from './focus/focusAlerts'
import { useFocus } from './focus/useFocus'
import { DueBanner } from './notifications/DueBanner'
import { amountNoted, type HabitNote } from './notifications/habitNote'
import { SaveWarning } from './SaveWarning'
import { onSettingsFromElsewhere } from './settingsElsewhere'
import {
  rescheduleNow,
  useNativeNotifications,
} from './notifications/useNativeNotifications'
import { usePressed } from './notifications/usePressed'
import { usePushSubscription } from './notifications/usePushSubscription'
import { notPutOff, stillDue, type Alert } from './notifications/schedule'
import { entryOf, inMinutes } from './notifications/snooze'
import { useReminderNotifications } from './notifications/useReminderNotifications'
import { blocksHere, remindersHere } from './calendar/timeZones'
import { Icon, type IconName } from './Icon'
import { Settings } from './Settings'
import { usePhoneServer } from './sync/usePhoneServer'
import { syncSummary, useSync } from './sync/useSync'
import { freeMissOf, isFreeMissOn } from './streaks/freeMiss'
import type { Earned } from './streaks/rewards'
import { KEPT_BLOCKS, blockRun, keepsStreak, runOn } from './streaks/streaks'
import { Sheet } from './Sheet'
import { useClock } from './timeZone'
import { UndoBar } from './UndoBar'
import { useOpenedFile } from './useOpenedFile'
import { useShortcuts } from './useShortcuts'
import { useDailyCopy } from './useDailyCopy'
import { savedWeekNumbers } from './weekStart'

type View = 'today' | 'week' | 'month' | 'list' | 'checklists' | 'settings'

const VIEWS: { view: View; label: string; icon: IconName }[] = [
  { view: 'today', label: 'Today', icon: 'today' },
  { view: 'week', label: 'Week', icon: 'week' },
  { view: 'month', label: 'Month', icon: 'month' },
  { view: 'list', label: 'List', icon: 'list' },
  { view: 'checklists', label: 'Checklists', icon: 'checklist' },
  { view: 'settings', label: 'Settings', icon: 'settings' },
]

const firstOfMonth = (d: Date) => new Date(d.getFullYear(), d.getMonth(), 1)

/** The week from `start` on: "Dec 21 – Dec 27, 2026". */
const weekRange = (start: Date) =>
  `${start.toLocaleDateString(undefined, {
    day: 'numeric',
    month: 'short',
  })} – ${addDays(start, 6).toLocaleDateString(undefined, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  })}`

function App() {
  const [view, setView] = useState<View>('today')
  /** A backup or calendar file dropped on the app; Settings imports it. */
  const [openedFile, setOpenedFile] = useState<File | null>(null)
  useOpenedFile((file) => {
    setOpenedFile(file)
    setView('settings')
  })
  const [weekStart, setWeekStart] = useState(() => startOfWeek(new Date()))
  const [weekNumbers, setWeekNumbers] = useState(savedWeekNumbers)
  /** Goes up when another tab changes the settings, so the pickers follow. */
  const [settingsFromElsewhere, setSettingsFromElsewhere] = useState(0)
  useEffect(
    () =>
      onSettingsFromElsewhere(() => {
        setSettingsFromElsewhere((n) => n + 1)
        // The first day of the week may be another one now.
        setWeekStart((w) => startOfWeek(addDays(w, 3)))
        setWeekNumbers(savedWeekNumbers())
      }),
    [],
  )
  /** The day gone to from the header, none after Today, and how often. */
  const [goneTo, setGoneTo] = useState<{ day?: string; times: number }>({
    times: 0,
  })
  // Counts presses of /, so the List view focuses its search on each one.
  const [searchPresses, setSearchPresses] = useState(0)
  const [month, setMonth] = useState(() => firstOfMonth(new Date()))
  const [checkDay, setCheckDay] = useState(() => startOfDay(new Date()))
  const [checklistMode, setChecklistMode] = useState<ChecklistMode>('day')
  /** Whether the year under the month was asked for, until it is shown. */
  const [yearAsked, setYearAsked] = useState(false)
  // A checklist being made or changed, in its own sheet.
  const [checklistSheet, setChecklistSheet] = useState<{
    editing?: Checklist
    copy?: Checklist
  } | null>(null)
  // A habit being made, or changed when one is given.
  const [habitSheet, setHabitSheet] = useState<{
    habit?: ChecklistItem
  } | null>(null)
  // Something to avoid being added, or changed when one is given.
  const [avoidSheet, setAvoidSheet] = useState<{
    item?: ChecklistItem
  } | null>(null)
  const checklistShows = checklistSheet?.editing
    ? checklistSheet.editing.id
    : `new-${checklistSheet?.copy?.id}`
  const calendar = useCalendarData()
  const { clock, refresh: refreshClock } = useClock(() => {
    // Days start at other moments now: from the middle of what was shown.
    const later = (d: Date, days: number) => new Date(+d + days * DAY_MS)
    setWeekStart((w) => startOfWeek(later(w, 3.5)))
    setMonth((m) => firstOfMonth(later(m, 15)))
    setCheckDay((d) => startOfDay(later(d, 0.5)))
  })
  // The entries as this device's clock has them; everything that shows or
  // announces them goes by these. Sync and backups keep them as saved.
  const reminders = useMemo(
    () => remindersHere(calendar.reminders, clock),
    [calendar.reminders, clock],
  )
  const blocks = useMemo(
    () => blocksHere(calendar.blocks, clock),
    [calendar.blocks, clock],
  )
  const [editing, setEditing] = useState<Editing | null>(null)
  // The day a repeating entry was opened on, so that day can be skipped.
  const [editingOn, setEditingOn] = useState<Date>()
  /** The block with a streak that the one being edited is in place of. */
  const standsInFor =
    editing?.kind === 'block'
      ? blocks.find((x) => x.id === editing.entry.standsFor && keepsStreak(x))
          ?.id
      : undefined
  // Adding and editing happen in a sheet over the calendar.
  // A new entry being added, starting at `at` when a time was picked, or
  // as a copy of another entry.
  const [adding, setAdding] = useState<{
    at?: Date
    until?: Date
    copy?: Editing
    /** The repeating entry the copy takes the place of, on this day only. */
    insteadOf?: { item: Editing; day: Date; was: NewEntry }
  } | null>(null)
  // What the sheet shows, so a new form starts fresh.
  const sheetShows = editing
    ? editing.entry.id
    : `new-${adding?.at?.getTime()}-${adding?.until?.getTime()}-${adding?.copy?.entry.id}-${adding?.insteadOf?.day.getTime()}`
  // Several entries typed at once. The text stays if the sheet is closed.
  const [several, setSeveral] = useState(false)
  const [severalText, setSeveralText] = useState('')
  const closeSheet = () => {
    setAdding(null)
    setEditing(null)
  }

  // An entry or checklist deleted, or a block dragged to new times, can be
  // put back the way it was for a few seconds, longer while the pointer or
  // focus is on the undo bar.
  const [undo, setUndo] = useState<{
    message: string
    /** What was changed, so the bar starts over for something else. */
    key: string
    restore: () => void
  } | null>(null)
  const [holdUndo, setHoldUndo] = useState(false)
  const offerRestore = (message: string, key: string, restore: () => void) => {
    setUndo({ message, key, restore })
    setHoldUndo(false)
  }
  const offerUndo = (message: string, before: Editing) =>
    offerRestore(message, before.entry.id, () =>
      calendar.restore(before.kind, before.entry),
    )
  const deleteEntry = (gone: Editing) => {
    if (gone.kind === 'block') calendar.removeBlock(gone.entry.id)
    else calendar.removeReminder(gone.entry.id)
    offerUndo(`Deleted “${gone.entry.title}”`, gone)
  }

  // Says where a dragged entry went, which a screen reader also reads out.
  const movedTo = (title: string, at: Date, allDay = false) =>
    `Moved “${title}” to ${
      allDay
        ? shortDay(dayKey(at))
        : `${at.toLocaleDateString(undefined, { weekday: 'short' })} ${formatTime(at)}`
    }`
  useEffect(() => {
    if (!undo || holdUndo) return
    const timer = setTimeout(() => setUndo(null), 8000)
    return () => clearTimeout(timer)
  }, [undo, holdUndo])

  // Checklists with a reminder alert like entries do.
  const checklistLists = {
    checklists: calendar.checklists,
    checks: calendar.checks,
  }
  const focusTimer = useFocus(calendar.noteFocused)
  useNativeNotifications(reminders, blocks, checklistLists, focusTimer.focus)
  const sync = useSync(calendar.data, calendar.updateAll)
  const push = usePushSubscription(sync.serverUrl, sync.token, clock)
  const phoneServer = usePhoneServer(sync.serverUrl, sync.token)
  const notifications = useReminderNotifications(
    reminders,
    blocks,
    checklistLists,
    clock,
    focusTimer.focus,
  )

  const habitWith = (id: string) =>
    calendar.checklists
      .find((x) => x.id === HABITS)
      ?.items.find((x) => x.id === id)

  const freeMiss = freeMissOf(calendar.checklists)
  /** How often in a row an item of a checklist was done by now. */
  const runNow = (id: string, item: ChecklistItem) => {
    const list = calendar.checklists.find((x) => x.id === id)
    const today = dayKey(new Date())
    return list
      ? runOn(list, item, calendar.checks, blocks, today, today, freeMiss)
      : 0
  }

  const takeReward = (earned: Earned) => {
    const { reward } = earned
    calendar.setRewardTaken(earned, dayKey(new Date()))
    offerRestore(`Took “${reward.text}”`, reward.id, () =>
      calendar.setRewardTaken(earned, undefined),
    )
  }

  /** Notes a habit from its reminder: one more of it, or all of it. */
  const noteHabit = ({ id, day }: HabitNote) => {
    for (const x of notifications.due) {
      // Earlier reminders of the same day are answered with it.
      if (x.habit?.id === id && x.habit.day === day) {
        notifications.dismiss(x.key)
      }
    }
    const habit = habitWith(id)
    const after = habit && amountNoted(calendar.checks, habit, day)
    if (!habit || !after) return
    const before = amountOn(calendar.checks, habit, day)
    const set = (amount: number) =>
      habit.track
        ? calendar.setHabitAmount(habit, day, amount)
        : calendar.toggleCheck(HABITS, day, habit.id)
    const goal = habit.track?.goal ?? 1
    set(after)
    offerRestore(
      after < goal
        ? `${habit.title}: ${after} of ${goal}`
        : `“${habit.title}” is done`,
      `habit ${habit.id} ${Date.now()}`,
      () => set(before),
    )
  }
  /** The day whose line was asked for, until the page is there to write it. */
  const [lineAsked, setLineAsked] = useState<string | null>(null)
  const writeLine = (day: string) => {
    setView('today')
    setLineAsked(day)
  }
  /**
   * Puts an alert off with a one-off reminder, so it also comes back as a
   * notification on the phone and through the server, not only in this page.
   */
  const snooze = (key: string, entry: Alert['entry'], until: Date) => {
    const alert = notifications.due.find((x) => x.key === key)
    const id = calendar.addReminder({
      ...entry,
      at: until.toISOString(),
      snoozed: key,
    })
    notifications.dismiss(key)
    const day = dayKey(until)
    offerRestore(
      `“${entry.title}” comes again ${
        day === dayKey(new Date()) ? '' : `on ${shortDay(day)} `
      }at ${formatTime(until)}`,
      id,
      () => {
        calendar.takeBack('reminder', id)
        if (alert) notifications.bringBack(alert)
      },
    )
  }
  useDailyCopy(calendar.data)
  usePressed({
    onHabit: noteHabit,
    onLine: writeLine,
    onSnooze: ({ key, minutes }) => {
      const entry = entryOf(key, calendar)
      if (entry) snooze(key, entry, inMinutes(minutes))
    },
  })

  const editReminder = (entry: Reminder, on?: Date) => {
    setEditing({ kind: 'reminder', entry })
    setEditingOn(on)
  }
  const editBlock = (entry: TimeBlock, on?: Date) => {
    setEditing({ kind: 'block', entry })
    setEditingOn(on)
  }

  /** The day that what is ticked on the day shown is kept under. */
  const tickDay = (listId: string) => {
    const day = dayKey(checkDay)
    const list = calendar.checklists.find((x) => x.id === listId)
    return (list && spanOn(list, day, blocks)?.first) ?? day
  }

  // Takes an item off a checklist, or a habit, from the day shown on.
  const removeItem = (listId: string, itemId: string) => {
    const list = calendar.checklists.find((x) => x.id === listId)
    const at = list?.items.findIndex((x) => x.id === itemId) ?? -1
    if (!list || at < 0) return
    const item = list.items[at]
    calendar.removeChecklistItem(listId, itemId, dayKey(checkDay))
    offerRestore(`Removed “${item.title}”`, item.id, () =>
      calendar.restoreChecklistItem(listId, item, at),
    )
  }

  const addSeveral = (entries: QuickEntry[]) => {
    const added = entries.map((entry) => {
      if (entry.kind === 'reminder') {
        const { kind, at, ...rest } = entry
        const id = calendar.addReminder({ ...rest, at: at.toISOString() })
        return { kind, id }
      }
      const { kind, start, end, ...rest } = entry
      const id = calendar.addBlock({
        ...rest,
        start: start.toISOString(),
        end: end.toISOString(),
      })
      return { kind, id }
    })
    offerRestore(
      added.length === 1
        ? `Added “${entries[0].title}”`
        : `Added ${added.length} entries`,
      added[0].id,
      () => {
        for (const { kind, id } of added) {
          calendar.takeBack(kind, id)
        }
      },
    )
  }

  // Puts what is too much for today on later days, all undone together.
  const moveLater = (moves: Move[]) => {
    for (const { item, at, end } of moves) {
      if (item.kind === 'block') {
        calendar.updateBlock(item.entry.id, {
          ...item.entry,
          start: at.toISOString(),
          end: end!.toISOString(),
        })
      } else {
        calendar.updateReminder(item.entry.id, {
          ...item.entry,
          at: at.toISOString(),
        })
      }
    }
    offerRestore(
      moves.length === 1
        ? movedTo(moves[0].item.entry.title, moves[0].at)
        : `Moved ${moves.length} to later days`,
      `later ${Date.now()}`,
      () => {
        for (const { item } of moves) calendar.restore(item.kind, item.entry)
      },
    )
  }

  const leaveOut = (item: Editing, day: Date) => {
    const skipped = [...(item.entry.skipped ?? []), dayKey(day)].sort()
    if (item.kind === 'block') {
      calendar.updateBlock(item.entry.id, { ...item.entry, skipped })
    } else {
      calendar.updateReminder(item.entry.id, { ...item.entry, skipped })
    }
  }

  // Leaves out one day of a repeating reminder or block.
  const skipDay = (item: Editing, day: Date) => {
    leaveOut(item, day)
    offerUndo(`Skipped “${item.entry.title}” on ${shortDay(dayKey(day))}`, item)
  }

  // Puts a one-off in place of one day of a repeating reminder or block.
  const changeDay = (
    item: Editing,
    day: Date,
    once: NewEntry,
    message = `Changed “${item.entry.title}” on ${shortDay(dayKey(day))}`,
  ) => {
    leaveOut(item, day)
    const id =
      once.kind === 'block'
        ? calendar.addBlock({ ...once.entry, standsFor: item.entry.id })
        : calendar.addReminder(once.entry)
    const days: [string, string] = [
      dayKey(day),
      dayKey(new Date(once.kind === 'block' ? once.entry.start : day)),
    ]
    calendar.moveTicks(item.entry.id, ...days)
    offerRestore(message, id, () => {
      calendar.moveTicks(item.entry.id, days[1], days[0])
      calendar.takeBack(once.kind, id)
      calendar.restore(item.kind, item.entry)
    })
    return id
  }

  // Adds what the sheet was filled in with, or puts it in place of the day
  // the sheet was for. Saved without a change, that day stays with the rest.
  const addFromSheet = (added: NewEntry) => {
    const only = adding?.insteadOf
    if (only) {
      if (!saysTheSame(only.was.entry, added.entry)) {
        changeDay(only.item, only.day, added)
      }
    } else if (added.kind === 'block') calendar.addBlock(added.entry)
    else calendar.addReminder(added.entry)
    closeSheet()
  }

  // Opens the sheet for just one day of a repeating entry.
  const editOnlyDay = (item: Editing, day: Date) => {
    const was = onceOn(item, day)
    if (!was) return
    setEditing(null)
    setAdding({
      copy: { ...was, entry: { ...was.entry, id: item.entry.id } } as Editing,
      insteadOf: { item, day, was },
    })
  }

  // The arrows in the header move by a week, a month, or for the
  // checklists a day, unless they show a week.
  const unit =
    view === 'month'
      ? 'month'
      : view === 'checklists' && checklistMode !== 'week'
        ? 'day'
        : 'week'
  const step = (by: number) => {
    if (view === 'month') {
      setMonth((m) => new Date(m.getFullYear(), m.getMonth() + by, 1))
    } else if (view === 'checklists') {
      setCheckDay((d) => addDays(d, unit === 'week' ? 7 * by : by))
    } else setWeekStart((w) => addDays(w, 7 * by))
  }

  const onCalendar = view !== 'settings' && view !== 'checklists'
  const stepping =
    view === 'week' ||
    view === 'month' ||
    (view === 'checklists' &&
      (checklistMode === 'day' || checklistMode === 'week'))
  const goToToday = () => {
    setWeekStart(startOfWeek(new Date()))
    setMonth(firstOfMonth(new Date()))
    setCheckDay(startOfDay(new Date()))
    setGoneTo(({ times }) => ({ times: times + 1 }))
  }
  /** Goes to a day picked in the header. The checklists have one of their own. */
  const goTo = (day: string) => {
    const date = fromDayKey(day)
    if (view === 'checklists') return setCheckDay(date)
    setWeekStart(startOfWeek(date))
    setMonth(firstOfMonth(date))
    setGoneTo(({ times }) => ({ day, times: times + 1 }))
  }
  /** The day that calendar opens on: the one gone to or today, if shown. */
  const dayFrom = (first: Date, last: Date) =>
    dayWithin(dayKey(first), dayKey(last), goneTo.day, dayKey(new Date()))

  // The Checklists tab's views in the order of their switch, which [ and ]
  // move through.
  const switchChecklistMode = (by: 1 | -1) => {
    const modes: ChecklistMode[] = ['day', 'week', 'month', 'missed', 'stats']
    const at = modes.indexOf(checklistMode) + by
    if (at >= 0 && at < modes.length) setChecklistMode(modes[at])
  }

  // Keys for the same things as the buttons, listed in Settings.
  useShortcuts({
    ...(onCalendar && { n: () => setAdding({}) }),
    ...(view === 'checklists' && {
      n: () => setChecklistSheet({}),
      '[': () => switchChecklistMode(-1),
      ']': () => switchChecklistMode(1),
    }),
    ...(stepping && {
      t: goToToday,
      ArrowLeft: () => step(-1),
      ArrowRight: () => step(1),
    }),
    ...Object.fromEntries(
      VIEWS.map((v, i) => [String(i + 1), () => setView(v.view)]),
    ),
    '/': () => {
      setView('list')
      setSearchPresses((n) => n + 1)
    },
  })

  /** ", week 12" after a date, if weeks are to show their number. */
  const inWeek = (date: Date) =>
    weekNumbers ? `, week ${weekNumber(date)}` : ''

  return (
    <div className="app">
      {/* A sidebar on larger screens, a tab bar at the bottom on phones. */}
      <nav className="app-nav" aria-label="Main">
        <div className="brand">
          {/* The favicon's drawing, coloured by the palette. */}
          <svg className="brand-mark" viewBox="0 0 64 64" aria-hidden="true">
            <rect x="14" y="17" width="36" height="32" rx="7" />
            <path d="M14 27h36M24 12v8M40 12v8" />
            <circle cx="32" cy="38" r="4" />
          </svg>
          <span>Quiet Calendar</span>
        </div>
        <ul>
          {VIEWS.map((v) => (
            <li key={v.view}>
              <button
                className="nav-item"
                aria-current={view === v.view ? 'page' : undefined}
                onClick={() => setView(v.view)}
              >
                <Icon name={v.icon} />
                <span>{v.label}</span>
              </button>
            </li>
          ))}
        </ul>
        <button
          className={
            sync.status.state === 'error' ? 'sync-chip problem' : 'sync-chip'
          }
          onClick={() => setView('settings')}
        >
          <Icon name="sync" />
          {syncSummary(sync.status, sync.pending)}
        </button>
      </nav>

      <main>
        <header className="page-header">
          <div>
            {view === 'week' ? (
              <DateJump
                key={view}
                title
                text={weekRange(weekStart)}
                day={dayFrom(weekStart, addDays(weekStart, 6))}
                onGo={goTo}
              />
            ) : view === 'month' ? (
              <DateJump
                key={view}
                title
                text={month.toLocaleDateString(undefined, {
                  month: 'long',
                  year: 'numeric',
                })}
                day={dayFrom(
                  month,
                  new Date(month.getFullYear(), month.getMonth() + 1, 0),
                )}
                onGo={goTo}
              />
            ) : (
              <h1>
                {view === 'today'
                  ? 'Today'
                  : view === 'list'
                    ? 'All entries'
                    : view === 'checklists'
                      ? 'Checklists'
                      : 'Settings'}
              </h1>
            )}
            {view === 'today' && (
              <p className="page-sub">
                {new Date().toLocaleDateString(undefined, {
                  weekday: 'long',
                  day: 'numeric',
                  month: 'long',
                })}
                {inWeek(new Date())}
              </p>
            )}
            {view === 'week' && weekNumbers && (
              <p className="page-sub">Week {weekNumber(weekStart)}</p>
            )}
            {view === 'checklists' && checklistMode === 'stats' && (
              <p className="page-sub">How each checklist has gone</p>
            )}
            {view === 'checklists' && checklistMode === 'week' && (
              <DateJump
                text={weekRange(startOfWeek(checkDay)) + inWeek(checkDay)}
                day={dayKey(checkDay)}
                onGo={goTo}
              />
            )}
            {view === 'checklists' && checklistMode === 'month' && (
              <p className="page-sub">How each day went</p>
            )}
            {view === 'checklists' && checklistMode === 'missed' && (
              <p className="page-sub">What was left undone this past week</p>
            )}
            {view === 'checklists' && checklistMode === 'day' && (
              <DateJump
                text={`${isSameDay(checkDay, new Date()) ? 'Today, ' : ''}${checkDay.toLocaleDateString(
                  undefined,
                  {
                    weekday: 'long',
                    day: 'numeric',
                    month: 'long',
                    year: yearIfOther(checkDay),
                  },
                )}`}
                day={dayKey(checkDay)}
                onGo={goTo}
              />
            )}
          </div>
          {(onCalendar || stepping) && (
            <div className="page-actions">
              {stepping && (
                <nav className="week-nav" aria-label={unit}>
                  <button
                    className="icon-button"
                    aria-label={`Previous ${unit}`}
                    onClick={() => step(-1)}
                  >
                    <Icon name="left" />
                  </button>
                  <button onClick={goToToday}>Today</button>
                  <button
                    className="icon-button"
                    aria-label={`Next ${unit}`}
                    onClick={() => step(1)}
                  >
                    <Icon name="right" />
                  </button>
                </nav>
              )}
              {view === 'today' && (
                <button onClick={() => setSeveral(true)}>
                  Several at once
                </button>
              )}
              {onCalendar && (
                <button className="primary" onClick={() => setAdding({})}>
                  <Icon name="plus" />
                  New
                </button>
              )}
              {view === 'checklists' && (
                <button
                  className="primary"
                  onClick={() => setChecklistSheet({})}
                >
                  <Icon name="plus" />
                  New checklist
                </button>
              )}
            </div>
          )}
        </header>

        {calendar.unsaved && (
          <SaveWarning onOpenSettings={() => setView('settings')} />
        )}

        <DueBanner
          due={stillDue(
            notPutOff(notifications.due, calendar.reminders),
            checklistLists,
            blocks,
          ).filter((x) => stillHolds(x, focusTimer.focus))}
          onHabit={noteHabit}
          onLine={writeLine}
          onDismiss={notifications.dismiss}
          onDismissAll={notifications.dismissAll}
          onSnooze={({ key, entry }, until) => snooze(key, entry, until)}
        />

        {view === 'settings' ? (
          <Settings
            key={settingsFromElsewhere}
            notifications={{
              onGranted: () => {
                rescheduleNow()
                push.refresh()
              },
            }}
            streaks={{
              remindAt: calendar.checklists.find((x) => x.id === STREAKS)
                ?.remindAt,
              onChange: calendar.setStreakWarning,
              freeMiss: isFreeMissOn(freeMiss, dayKey(new Date())),
              onFreeMiss: (on) => calendar.setFreeMiss(on, dayKey(new Date())),
            }}
            line={{
              remindAt: calendar.checklists.find((x) => x.id === LINE)
                ?.remindAt,
              onChange: calendar.setLineReminder,
            }}
            sync={{
              status: sync.status,
              serverUrl: sync.serverUrl,
              onConnect: sync.connect,
              onDisconnect: sync.disconnect,
              onSyncNow: sync.syncNow,
              phoneServer,
            }}
            backup={{
              data: calendar.data,
              here: { reminders, blocks },
              updateAll: calendar.updateAll,
              onServerUrl: sync.offerServerUrl,
              given: openedFile,
              onGivenTaken: () => setOpenedFile(null),
            }}
            deleted={{
              onPutBack: calendar.putBack,
              onEmpty: () => {
                const { bin = [] } = calendar.data
                calendar.setBin([])
                offerRestore('Deleted for good', 'bin', () =>
                  calendar.setBin(bin),
                )
              },
            }}
            // From the middle of the week shown, so it stays the same week:
            // its first day alone can belong to the week before.
            timeZone={{ clock, onChange: refreshClock }}
            onWeeks={() => {
              setWeekStart((w) => startOfWeek(addDays(w, 3)))
              setWeekNumbers(savedWeekNumbers())
            }}
          />
        ) : null}

        <Sheet
          open={adding !== null || editing !== null}
          onClose={closeSheet}
          label={editing ? 'Edit entry' : 'New entry'}
          shows={sheetShows}
        >
          <EntryForm
            key={sheetShows}
            editing={editing}
            copyOf={adding?.copy}
            blocks={blocks}
            startsAt={adding?.at}
            endsAt={adding?.until}
            onlyOn={adding?.insteadOf?.day}
            onAddReminder={(entry) => addFromSheet({ kind: 'reminder', entry })}
            onAddBlock={(entry) => addFromSheet({ kind: 'block', entry })}
            onUpdateReminder={calendar.updateReminder}
            onUpdateBlock={calendar.updateBlock}
            onDoneEditing={closeSheet}
            onDelete={() => {
              if (editing) deleteEntry(editing)
              closeSheet()
            }}
            onDuplicate={() => {
              setEditing(null)
              setAdding({ copy: editing ?? undefined })
            }}
            occurrence={editingOn}
            blockChecklists={
              editing?.kind === 'block' && editingOn
                ? blockProgress(
                    calendar.checklists,
                    calendar.checks,
                    editing.entry.standsFor ?? editing.entry.id,
                    dayKey(editingOn),
                    blocks,
                  ).map(({ list, done, total }) => ({
                    title: list.title,
                    done,
                    total,
                  }))
                : []
            }
            blockRun={
              editing?.kind === 'block'
                ? blockRun(
                    editing.entry,
                    calendar.checks,
                    dayKey(new Date()),
                    freeMiss,
                    blocks,
                  )
                : 0
            }
            blockStandsIn={standsInFor !== undefined}
            blockDone={
              editing?.kind === 'block' &&
              !!editingOn &&
              doneOn(calendar.checks, KEPT_BLOCKS, dayKey(editingOn)).includes(
                standsInFor ?? editing.entry.id,
              )
            }
            onBlockDone={() => {
              if (!editing || !editingOn) return
              const day = dayKey(editingOn)
              calendar.toggleCheck(
                KEPT_BLOCKS,
                day,
                standsInFor ?? editing.entry.id,
              )
            }}
            onOpenChecklists={() => {
              if (editingOn) setCheckDay(startOfDay(editingOn))
              setChecklistMode('day')
              setView('checklists')
              closeSheet()
            }}
            onSkip={() => {
              if (editing && editingOn) skipDay(editing, editingOn)
              closeSheet()
            }}
            onOnlyDay={() => {
              if (editing && editingOn) editOnlyDay(editing, editingOn)
            }}
            onClose={closeSheet}
          />
        </Sheet>

        <Sheet
          open={several}
          onClose={() => setSeveral(false)}
          label="Several at once"
        >
          <SeveralForm
            text={severalText}
            onText={setSeveralText}
            onAdd={addSeveral}
            onClose={() => setSeveral(false)}
          />
        </Sheet>

        <Sheet
          open={checklistSheet !== null}
          onClose={() => setChecklistSheet(null)}
          label={checklistSheet?.editing ? 'Edit checklist' : 'New checklist'}
          shows={checklistShows}
        >
          {checklistSheet && (
            <ChecklistForm
              key={checklistShows}
              editing={checklistSheet.editing}
              copyOf={checklistSheet.copy}
              day={dayKey(checkDay)}
              blocks={blocks}
              runOf={(item) => runNow(checklistSheet.editing?.id ?? '', item)}
              onSave={(fields) => {
                const editing = checklistSheet.editing
                if (editing) calendar.updateChecklist(editing.id, fields)
                else calendar.addChecklist(fields, dayKey(checkDay))
              }}
              onDelete={() => {
                const gone = checklistSheet.editing
                if (!gone) return
                calendar.removeChecklist(gone.id)
                offerRestore(`Deleted “${gone.title}”`, gone.id, () =>
                  calendar.restoreChecklist(gone),
                )
                setChecklistSheet(null)
              }}
              onDuplicate={() =>
                setChecklistSheet({ copy: checklistSheet.editing })
              }
              onClose={() => setChecklistSheet(null)}
            />
          )}
        </Sheet>

        <Sheet
          open={habitSheet !== null}
          onClose={() => setHabitSheet(null)}
          label={habitSheet?.habit ? 'Edit habit' : 'New habit'}
          shows={habitSheet?.habit?.id ?? 'new'}
        >
          {habitSheet && (
            <HabitForm
              editing={habitSheet.habit}
              day={dayKey(checkDay)}
              run={habitSheet.habit ? runNow(HABITS, habitSheet.habit) : 0}
              onSave={({ title, ...rest }) => {
                const day = dayKey(checkDay)
                const { habit } = habitSheet
                if (habit)
                  calendar.updateHabit(habit.id, { title, ...rest }, day)
                else calendar.addChecklistItem(HABITS, title, day, rest)
              }}
              onDelete={() => {
                if (habitSheet.habit) removeItem(HABITS, habitSheet.habit.id)
                setHabitSheet(null)
              }}
              onClose={() => setHabitSheet(null)}
            />
          )}
        </Sheet>

        <Sheet
          open={avoidSheet !== null}
          onClose={() => setAvoidSheet(null)}
          label={avoidSheet?.item ? 'Edit' : 'New thing to avoid'}
        >
          {avoidSheet && (
            <AvoidForm
              editing={avoidSheet.item}
              checks={calendar.checks}
              today={dayKey(new Date())}
              onSave={(title, since, rewards) => {
                const { item } = avoidSheet
                if (item) calendar.updateAvoided(item.id, title, since, rewards)
                else calendar.addChecklistItem(AVOID, title, since, { rewards })
              }}
              onDelete={() => {
                if (avoidSheet.item) removeItem(AVOID, avoidSheet.item.id)
                setAvoidSheet(null)
              }}
              onClose={() => setAvoidSheet(null)}
            />
          )}
        </Sheet>

        {undo && (
          <UndoBar
            key={undo.key}
            message={undo.message}
            onUndo={() => {
              undo.restore()
              setUndo(null)
            }}
            onHold={setHoldUndo}
          />
        )}

        {view === 'today' && (
          <TodayView
            reminders={reminders}
            blocks={blocks}
            onEditReminder={editReminder}
            onEditBlock={editBlock}
            checklists={calendar.checklists}
            checks={calendar.checks}
            onOpenChecklists={(day) => {
              setCheckDay(fromDayKey(day))
              setChecklistMode('day')
              setView('checklists')
            }}
            onOpenWeek={(day) => {
              setCheckDay(fromDayKey(day))
              setChecklistMode('week')
              setView('checklists')
            }}
            onOpenYear={(year) => {
              setCheckDay(new Date(year, 11, 31))
              setChecklistMode('month')
              setYearAsked(true)
              setView('checklists')
            }}
            onHabitToggle={(habit, day) =>
              calendar.toggleCheck(HABITS, day, habit)
            }
            onHabitAmount={calendar.setHabitAmount}
            onHappened={(item, day) => calendar.toggleCheck(AVOID, day, item)}
            onTopText={(day, place, text) =>
              calendar.setText(TOP, day, place, text)
            }
            onTopToggle={(day, place) => calendar.toggleCheck(TOP, day, place)}
            onTopFill={calendar.setTop}
            onLine={calendar.setLine}
            lineAsked={lineAsked}
            onLineAnswered={() => setLineAsked(null)}
            onBlockDone={(block, day) =>
              calendar.toggleCheck(KEPT_BLOCKS, day, block)
            }
            onTakeReward={takeReward}
            onEnergy={calendar.setEnergy}
            focusTimer={focusTimer}
            onMoveLater={moveLater}
          />
        )}
        {view === 'month' && (
          <MonthView
            key={goneTo.times}
            month={month}
            goneTo={goneTo.day}
            weekNumbers={weekNumbers}
            reminders={reminders}
            blocks={blocks}
            onEditReminder={editReminder}
            onEditBlock={editBlock}
            onStep={step}
          />
        )}
        {view === 'week' && (
          <WeekView
            weekStart={weekStart}
            goneTo={goneTo}
            reminders={reminders}
            blocks={blocks}
            onEditReminder={editReminder}
            onEditBlock={editBlock}
            onStep={step}
            onAddAt={(at, until) => setAdding({ at, until })}
            onMoveBlock={(b, start, end) => {
              calendar.updateBlock(b.id, {
                ...b,
                start: start.toISOString(),
                end: end.toISOString(),
              })
              offerUndo(
                start.getTime() === Date.parse(b.start)
                  ? `“${b.title}” now ends at ${formatTime(end)}`
                  : movedTo(b.title, start, b.allDay),
                { kind: 'block', entry: b },
              )
            }}
            onDelete={deleteEntry}
            checklists={calendar.checklists}
            checks={calendar.checks}
            onMoveDay={(item, day, start, end) => {
              const { title } = item.entry
              const what =
                start.getTime() === day.getTime()
                  ? `“${title}” ends at ${formatTime(end)}`
                  : movedTo(
                      title,
                      start,
                      item.kind === 'block' && item.entry.allDay,
                    )
              return changeDay(
                item,
                day,
                onceAt(item, start, end),
                `${what}, this time only`,
              )
            }}
            onMoveReminder={(r, at) => {
              calendar.updateReminder(r.id, { ...r, at: at.toISOString() })
              offerUndo(movedTo(r.title, at), { kind: 'reminder', entry: r })
            }}
          />
        )}
        {view === 'checklists' && (
          <ChecklistsView
            day={dayKey(checkDay)}
            today={dayKey(new Date())}
            checklists={calendar.checklists}
            checks={calendar.checks}
            blocks={blocks}
            onAdd={(list, title) =>
              calendar.addChecklistItem(list, title, dayKey(checkDay))
            }
            onRemove={removeItem}
            onHabit={(habit) => setHabitSheet({ habit })}
            onAvoid={(item) => setAvoidSheet({ item })}
            onHabitAmount={(habit, amount) =>
              calendar.setHabitAmount(habit, dayKey(checkDay), amount)
            }
            onTakeReward={takeReward}
            onToggle={(list, item) =>
              calendar.toggleCheck(list, tickDay(list), item)
            }
            onTickAll={(list) => {
              const day = tickDay(list.id)
              const before = doneOn(calendar.checks, list.id, day)
              const on = itemsOn(list, dayKey(checkDay), calendar.checks)
              const all = on.map((x) => x.id)
              calendar.setChecks(list.id, day, all)
              offerRestore(`Ticked all of “${list.title}”`, list.id, () =>
                calendar.setChecks(list.id, day, before),
              )
            }}
            onRestDay={(list, rest) =>
              calendar.setRestDay(list, tickDay(list), rest)
            }
            onEdit={(list) => setChecklistSheet({ editing: list })}
            onTick={calendar.toggleCheck}
            onStep={step}
            onPickDay={(day) => {
              setCheckDay(fromDayKey(day))
              setChecklistMode('day')
            }}
            mode={checklistMode}
            onMode={setChecklistMode}
            yearAsked={yearAsked}
            onYearShown={() => setYearAsked(false)}
          />
        )}

        {view === 'list' && (
          <ListView
            reminders={reminders}
            blocks={blocks}
            onEditReminder={editReminder}
            onEditBlock={editBlock}
            searchPresses={searchPresses}
          />
        )}
      </main>
    </div>
  )
}

export default App
