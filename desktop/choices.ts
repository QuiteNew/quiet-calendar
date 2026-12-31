import { readFileSync, writeFileSync } from 'node:fs'

/** What the desktop app remembers besides the calendar. */
export interface Choices {
  /** Closing the window leaves the app in the tray, so reminders arrive. */
  keepRunning: boolean
  /** Whether it has said so, the first time the window was closed. */
  toldAboutTray: boolean
  /** Keeps a copy of the calendar for each day. */
  dailyCopy: boolean
}

/** The saved choices, with the usual ones for any missing or damaged. */
export function readChoices(file: string): Choices {
  let saved: Partial<Record<keyof Choices, unknown>> = {}
  try {
    saved = Object(JSON.parse(readFileSync(file, 'utf8')))
  } catch {
    // Not saved yet, or unreadable.
  }
  return {
    keepRunning: saved.keepRunning !== false,
    toldAboutTray: saved.toldAboutTray === true,
    dailyCopy: saved.dailyCopy !== false,
  }
}

export function saveChoices(file: string, choices: Choices): void {
  try {
    writeFileSync(file, JSON.stringify(choices))
  } catch (error) {
    console.warn("Couldn't save the app's choices:", error)
  }
}
