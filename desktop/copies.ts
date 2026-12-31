import {
  mkdirSync,
  readdirSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { join } from 'node:path'

/*
 * A copy of the calendar for each day the app was running, as the same kind of
 * file that Export makes, so any of them can be brought back with Import.
 */

/** How many are kept. */
const KEPT = 14
const NAME = /^quiet-calendar-(\d{4}-\d{2}-\d{2})\.json$/

export const copyName = (day: string) => `quiet-calendar-${day}.json`

/** `date` as the day it is here, such as 2026-12-31. */
export function dayOf(date: Date): string {
  const two = (n: number) => String(n).padStart(2, '0')
  const year = String(date.getFullYear()).padStart(4, '0')
  return `${year}-${two(date.getMonth() + 1)}-${two(date.getDate())}`
}

/** The days there is a copy of in `folder`, the newest first. */
export function copiesIn(folder: string): string[] {
  try {
    return readdirSync(folder)
      .flatMap((name) => NAME.exec(name)?.[1] ?? [])
      .sort()
      .reverse()
  } catch {
    // None was made yet.
    return []
  }
}

/** Whether today has no copy yet. */
export const isCopyDue = (folder: string, now = new Date()): boolean =>
  !copiesIn(folder).includes(dayOf(now))

/**
 * Keeps `backup` as the copy of today, unless there is one, and only the
 * newest few. The first of the day stays, as it is from before whatever goes
 * wrong later that day.
 */
export function saveCopy(
  folder: string,
  backup: string,
  now = new Date(),
): void {
  if (!isCopyDue(folder, now)) return
  mkdirSync(folder, { recursive: true })
  // Written under another name first, so one cut short never counts as a copy.
  const unfinished = join(folder, 'unfinished')
  writeFileSync(unfinished, backup)
  renameSync(unfinished, join(folder, copyName(dayOf(now))))
  for (const day of copiesIn(folder).slice(KEPT)) {
    rmSync(join(folder, copyName(day)), { force: true })
  }
}
