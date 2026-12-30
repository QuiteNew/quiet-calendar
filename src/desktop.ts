import type { HabitNote } from './notifications/habitNote'

export interface DesktopChoices {
  /** Closing the window leaves the app running in the tray. */
  keepRunning: boolean
  /** Starts with the computer; null where it can't, as when run from sources. */
  startAtLogin: boolean | null
}

/** What the desktop app's preload script gives the page. */
export interface Desktop {
  /**
   * Sends a sync request from outside the page. The page has a secure address
   * of its own, from which a browser doesn't allow calls to a plain http
   * server, such as the phone's on the same Wi-Fi.
   */
  sync(
    serverUrl: string,
    token: string,
    body: string,
  ): Promise<{ status: number; body: string }>
  /** A file the app was opened with, once, or null when there is none. */
  takeFile(): Promise<{ name: string; bytes: Uint8Array } | null>
  /** Calls `listener` when there is one to take; gives a way to stop. */
  onFile(listener: () => void): () => void
  /** Opens the window or brings it to the front. */
  show(): Promise<void>
  /**
   * Shows a habit's reminder with a button on it, which the notifications a
   * page can show by itself don't have.
   */
  notify(note: {
    title: string
    body: string
    button: string
    habit: HabitNote
  }): Promise<void>
  /** The habits whose button was pressed, once each. */
  takeHabits(): Promise<HabitNote[]>
  /** Calls `listener` when there are some to take; gives a way to stop. */
  onHabit(listener: () => void): () => void
  choices(): Promise<DesktopChoices>
  /** Changes some of the choices and gives them all as they are now. */
  choose(change: Partial<DesktopChoices>): Promise<DesktopChoices>
}

/** Set in the desktop app only. */
export const desktop = (globalThis as { desktop?: Desktop }).desktop
