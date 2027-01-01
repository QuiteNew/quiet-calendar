import type { TimeBlock } from './types.ts'

/*
 * When a time block alerts: once, or a second time earlier, such as a day and
 * an hour before an exam. The one closest to it is kept where a single alert
 * always was, so versions that know of no second one still show that.
 */

type AlertOn = NonNullable<TimeBlock['alertOn']>

/** How many minutes before it starts a block alerts, the closest first. */
export const alertsBefore = (block: Partial<TimeBlock>): number[] => [
  ...new Set(
    [block.alertMinutesBefore, block.alertEarlier].filter((x) => x != null),
  ),
]

/** The days and times an all-day block alerts on, the closest first. */
export const alertsOn = (block: Partial<TimeBlock>): AlertOn[] =>
  [block.alertOn, block.alertOnEarlier].filter((x) => x != null)

/** Whether it alerts at all. */
export const hasAlert = (block: TimeBlock) =>
  (block.allDay ? alertsOn(block) : alertsBefore(block)).length > 0

const DAY = 24 * 60

/** How many minutes before its first midnight an all-day block alerts. */
export function minutesAhead({ daysBefore, time }: AlertOn): number {
  const [h, m] = time.split(':').map(Number)
  return daysBefore * DAY - h * 60 - m
}

/** What the minutes before a block are written in. */
export const UNITS = { minute: 1, hour: 60, day: DAY }
export type Unit = keyof typeof UNITS

/** An alert as it is being typed: nothing when there is no number yet. */
export interface BeforeDraft {
  count: string
  unit: Unit
}

/** An alert of an all-day block being picked, without one if `days` is empty. */
export interface OnDraft {
  days: string
  time: string
}

/** Minutes in the largest unit they are a whole number of. */
function inUnits(minutes: number): BeforeDraft {
  const unit: Unit =
    minutes === 0 || minutes % 60 !== 0
      ? 'minute'
      : minutes % DAY !== 0
        ? 'hour'
        : 'day'
  return { count: String(minutes / UNITS[unit]), unit }
}

/** The two alerts of a block as the form starts out with them. */
export const beforeDrafts = (block: Partial<TimeBlock>): BeforeDraft[] => {
  const [closest, earlier] = alertsBefore(block).map(inUnits)
  return [
    closest ?? { count: '', unit: 'minute' },
    earlier ?? { count: '', unit: 'day' },
  ]
}

export const onDrafts = (block: Partial<TimeBlock>): OnDraft[] => {
  const [closest, earlier] = alertsOn(block).map(({ daysBefore, time }) => ({
    days: String(daysBefore),
    time,
  }))
  const none = { days: '', time: '09:00' }
  return [closest ?? none, earlier ?? none]
}

const wholeNumber = (text: string) => Math.max(0, Math.floor(Number(text) || 0))

/** What was typed, as the block keeps it. Twice the same is once. */
export function alertsFrom(
  drafts: BeforeDraft[],
): Pick<TimeBlock, 'alertMinutesBefore' | 'alertEarlier'> {
  const minutes = drafts
    .filter((x) => x.count.trim() !== '')
    .map((x) => wholeNumber(x.count) * UNITS[x.unit])
  const [alertMinutesBefore, alertEarlier] = [...new Set(minutes)].sort(
    (a, b) => a - b,
  )
  return { alertMinutesBefore, alertEarlier }
}

/** The same for an all-day block. */
export function alertsOnFrom(
  drafts: OnDraft[],
): Pick<TimeBlock, 'alertOn' | 'alertOnEarlier'> {
  const [alertOn, alertOnEarlier] = drafts
    .filter((x) => x.days !== '')
    .map((x) => ({ daysBefore: wholeNumber(x.days), time: x.time }))
    .sort((a, b) => minutesAhead(a) - minutesAhead(b))
    .filter(
      (x, i, all) => i === 0 || minutesAhead(all[i - 1]) !== minutesAhead(x),
    )
  return { alertOn, alertOnEarlier }
}
