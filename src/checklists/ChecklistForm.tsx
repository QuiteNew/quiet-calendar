import { useState, type FormEvent } from 'react'
import { Icon } from '../Icon'
import {
  WEEKDAY_LABELS,
  dayKey,
  formatTime,
  inWeekOrder,
} from '../calendar/dates'
import { daysBeforeLabel } from '../calendar/allDay'
import { everyOf, isRepeating } from '../calendar/recurrence'
import { everyLabel } from '../calendar/repeatLabel'
import { DateField } from '../calendar/DateField'
import { isDayKey } from '../calendar/shape'
import { TimeField } from '../calendar/TimeField'
import type {
  Checklist,
  ChecklistItem,
  Reward,
  TimeBlock,
} from '../calendar/types'
import type { ChecklistFields } from '../calendar/useCalendarData'
import { rewardsFrom, type RewardDraft } from '../streaks/rewards'
import { EVERY_DAY, HABITS } from './checklist'
import { SheetItems } from './SheetItems'

interface Props {
  /** The checklist being edited, or none for a new one. */
  editing?: Checklist
  /** A new list starts as a copy of this one: its name, kind and items. */
  copyOf?: Checklist
  /** The day shown, where a new period starts. */
  day: string
  /** Time blocks a list can go with. */
  blocks: TimeBlock[]
  /** How often in a row an item of the list being edited was done by now. */
  runOf: (item: ChecklistItem) => number
  onSave: (fields: ChecklistFields) => void
  onDelete?: () => void
  /** Starts a new list filled in from the one being edited. */
  onDuplicate?: () => void
  onClose: () => void
}

/** Days from `a` to `b`, as 2026-12-18. */
const OUT_OF_RANGE = 'Pick a day between 1970 and 9999.'

function daysApart(a: string, b: string): number {
  const at = (key: string) => {
    const [y, m, d] = key.split('-').map(Number)
    return Date.UTC(y, m - 1, d)
  }
  return Math.round((at(b) - at(a)) / 86_400_000)
}

/** The local date `days` after `day`, both as 2026-12-18. */
function addToDay(day: string, days: number): string {
  const [y, m, d] = day.split('-').map(Number)
  const date = new Date(y, m - 1, d + days)
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

/** "Gym, Tu Th 7:00 PM" or "Dentist, Dec 22, 4:00 PM". */
function blockLabel(b: TimeBlock): string {
  const start = new Date(b.start)
  const when =
    everyOf(b) || b.interval
      ? everyLabel(b, start) + ','
      : isRepeating(b)
        ? inWeekOrder(b.days!)
            .map((d) => WEEKDAY_LABELS[d])
            .join(' ')
        : start.toLocaleDateString(undefined, {
            day: 'numeric',
            month: 'short',
          }) + ','
  return `${b.title}, ${when} ${b.allDay ? 'all day' : formatTime(start)}`
}

/**
 * Makes a checklist or changes one: its name, and whether it runs every day,
 * between two dates, until a goal, or with a time block.
 */
export function ChecklistForm({
  editing,
  copyOf,
  day,
  blocks,
  runOf,
  onSave,
  onDelete,
  onDuplicate,
  onClose,
}: Props) {
  // A copy keeps the length of its period or the time to its deadline, but
  // starts on the day shown.
  const source = editing ?? copyOf
  const length =
    copyOf?.from && copyOf.to ? daysApart(copyOf.from, copyOf.to) : 29
  const [title, setTitle] = useState(source?.title ?? '')
  const [kind, setKind] = useState(source?.kind ?? 'forever')
  const [from, setFrom] = useState(editing?.from ?? day)
  const [to, setTo] = useState(editing?.to ?? addToDay(day, length))
  // A goal starts the day it is made, or keeps the start it had.
  const goalFrom = editing?.kind === 'goal' ? editing.from! : day
  // Blocks to pick from: repeating ones, then one-offs still to come, and
  // whichever one the list already goes with.
  const [now] = useState(Date.now)
  const choices = [
    ...blocks.filter(isRepeating),
    ...blocks
      .filter((b) => !isRepeating(b) && Date.parse(b.end) > now)
      // One in place of a day of another goes with that one's list.
      .filter((b) => !blocks.some((x) => x.id === b.standsFor))
      .sort((a, b) => a.start.localeCompare(b.start)),
    ...blocks.filter(
      (b) =>
        b.id === editing?.block && !isRepeating(b) && Date.parse(b.end) <= now,
    ),
  ]
  const [block, setBlock] = useState(source?.block ?? choices[0]?.id ?? '')
  // A list for a block is named after it until a name is typed.
  const pickBlock = (id: string) => {
    const old = blocks.find((b) => b.id === block)
    if (!title.trim() || title === old?.title) {
      setTitle(blocks.find((b) => b.id === id)?.title ?? title)
    }
    setBlock(id)
  }
  const [remindAt, setRemindAt] = useState(source?.remindAt ?? '')
  const [remindBefore, setRemindBefore] = useState(!!source?.remindBefore)
  const [streak, setStreak] = useState(source?.streak !== false)
  const [error, setError] = useState('')
  // The items still on the list, to rename or put in another order.
  const [items, setItems] = useState(
    () => source?.items.filter((x) => !x.until) ?? [],
  )
  const rename = (id: string, title: string) =>
    setItems((all) => all.map((x) => (x.id === id ? { ...x, title } : x)))
  const move = (i: number, by: -1 | 1) =>
    setItems((all) => {
      const next = [...all]
      ;[next[i], next[i + by]] = [next[i + by], next[i]]
      return next
    })
  // The rewards changed here, by item. Habits have them in their own sheets.
  const [drafts, setDrafts] = useState<Record<string, RewardDraft[]>>({})
  const [open, setOpen] = useState<string>()
  const earns = !!editing && editing.id !== HABITS && kind !== 'goal' && streak
  const save = (
    fields: Omit<
      ChecklistFields,
      'remindAt' | 'remindBefore' | 'streak' | 'items'
    >,
    rewards: Record<string, Reward[] | undefined>,
  ) =>
    onSave({
      ...fields,
      remindAt: remindAt || undefined,
      remindBefore:
        (kind === 'block' && !!remindAt && remindBefore) || undefined,
      streak: streak ? undefined : false,
      items: {
        order: items.map((x) => x.id),
        // An emptied name keeps the old one.
        titles: Object.fromEntries(
          items
            .filter((x) => x.title.trim())
            .map((x) => [x.id, x.title.trim()]),
        ),
        rewards,
      },
    })
  // Every day and Habits are always there, so they can be renamed but not
  // ended or deleted.
  const fixed = editing?.id === EVERY_DAY || editing?.id === HABITS

  function handleSubmit(e: FormEvent) {
    e.preventDefault()
    const name = title.trim() || blocks.find((b) => b.id === block)?.title
    if (!name) return setError('Give it a name.')
    const rewards: Record<string, Reward[] | undefined> = {}
    for (const item of earns ? items : []) {
      if (!drafts[item.id]) continue
      const written = rewardsFrom(
        drafts[item.id],
        item.rewards,
        runOf(item),
        dayKey(new Date()),
      )
      if (written.error) {
        setOpen(item.id)
        return setError(written.error)
      }
      rewards[item.id] = written.rewards
    }
    if (kind === 'block') {
      if (!block) return setError('Add a time block first, then its list.')
      save(
        { title: name, kind, block, from: undefined, to: undefined },
        rewards,
      )
    } else if (kind === 'goal') {
      if (!to) return setError('Pick a deadline.')
      if (!isDayKey(to)) return setError(OUT_OF_RANGE)
      if (to < goalFrom)
        return setError("The deadline can't be before the goal starts.")
      save({ title: name, kind, from: goalFrom, to, block: undefined }, rewards)
    } else if (kind === 'period') {
      if (!from || !to) return setError('Pick the first and last day.')
      if (!isDayKey(from) || !isDayKey(to)) return setError(OUT_OF_RANGE)
      if (to < from)
        return setError('The last day must not be before the first.')
      save({ title: name, kind, from, to, block: undefined }, rewards)
    } else
      save(
        {
          title: name,
          kind,
          from: undefined,
          to: undefined,
          block: undefined,
        },
        rewards,
      )
    onClose()
  }

  return (
    <form className="entry-form" onSubmit={handleSubmit}>
      <header className="form-head">
        <h2 className="sheet-title">
          {editing ? 'Edit checklist' : 'New checklist'}
        </h2>
      </header>

      <label className="field">
        <span>Name</span>
        <input
          className="title-input"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          data-autofocus
          placeholder="Morning, December, Exam weeks"
        />
      </label>

      {!fixed && (
        <label className="field">
          <span>Runs</span>
          <select
            value={kind}
            onChange={(e) => setKind(e.target.value as Checklist['kind'])}
          >
            <option value="forever">Every day</option>
            <option value="period">Between two dates</option>
            <option value="goal">Until a goal is reached</option>
            <option value="block">With a time block</option>
          </select>
        </label>
      )}

      {kind === 'block' && (
        <label className="field">
          <span>Time block</span>
          <select
            value={block}
            onChange={(e) => pickBlock(e.target.value)}
            disabled={choices.length === 0}
          >
            {choices.length === 0 && (
              <option value="">No time blocks yet</option>
            )}
            {choices.map((b) => (
              <option key={b.id} value={b.id}>
                {blockLabel(b)}
              </option>
            ))}
          </select>
          <small className="field-hint">
            It shows on each day the block happens, ticked afresh each time, and
            can be ticked before.
          </small>
        </label>
      )}

      {kind === 'goal' && (
        <div className="field">
          <span>Deadline</span>
          <DateField label="Deadline" value={to} onChange={setTo} />
          <small className="field-hint">
            Each step is ticked once, any day up to the deadline.
          </small>
        </div>
      )}

      {kind === 'period' && (
        <div className="field-pair">
          <div className="field">
            <span>First day</span>
            <DateField label="First day" value={from} onChange={setFrom} />
          </div>
          <div className="field">
            <span>Last day</span>
            <DateField label="Last day" value={to} onChange={setTo} />
          </div>
        </div>
      )}

      {items.length > 0 && (
        <SheetItems
          items={items}
          onRename={rename}
          onMove={move}
          rewards={
            earns
              ? {
                  drafts,
                  onChange: (id, x) => {
                    setError('')
                    setDrafts((all) => ({ ...all, [id]: x }))
                  },
                  open,
                  onOpen: setOpen,
                  runOf,
                }
              : undefined
          }
        />
      )}

      <div className="field">
        <span>Remind me at</span>
        <div className="sentence">
          <TimeField
            label="Remind me at"
            value={remindAt}
            onChange={setRemindAt}
            optional
          />
          {kind === 'block' && remindAt && (
            <select
              aria-label="Which day"
              value={remindBefore ? 1 : 0}
              onChange={(e) => setRemindBefore(e.target.value === '1')}
            >
              {[0, 1].map((n) => (
                <option key={n} value={n}>
                  {daysBeforeLabel(n)}
                </option>
              ))}
            </select>
          )}
        </div>
        <small className="field-hint">
          {kind === 'goal'
            ? 'Optional. The day before the deadline and on the day itself, while steps are left.'
            : kind === 'block'
              ? 'Optional. Only while something on it is still unticked.'
              : 'Optional. Only on days the list runs, and only while something on it is still unticked.'}
        </small>
      </div>

      {kind !== 'goal' && editing?.id !== HABITS && (
        <fieldset className="field">
          <legend>Streaks</legend>
          <ul className="import-parts">
            <li>
              <label>
                <input
                  type="checkbox"
                  checked={streak}
                  onChange={(e) => setStreak(e.target.checked)}
                />
                <span>
                  Keep streaks
                  <small>
                    One for each item. Settings has a warning before one is
                    lost.
                  </small>
                </span>
              </label>
            </li>
          </ul>
        </fieldset>
      )}

      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}

      <footer className="form-actions">
        {editing && onDelete && !fixed && (
          <button type="button" className="danger" onClick={onDelete}>
            <Icon name="trash" />
            <span className="button-label">Delete</span>
          </button>
        )}
        {editing && onDuplicate && editing.id !== HABITS && (
          <button type="button" onClick={onDuplicate}>
            <Icon name="copy" />
            <span className="button-label">Duplicate</span>
          </button>
        )}
        <button type="button" className="push-right" onClick={onClose}>
          Cancel
        </button>
        <button type="submit">{editing ? 'Save' : 'Add'}</button>
      </footer>
    </form>
  )
}
