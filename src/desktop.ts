import type { Pressed, Shown } from './notifications/habitNote'

export interface DesktopChoices {
  /** Closing the window leaves the app running in the tray. */
  keepRunning: boolean
  /** Starts with the computer; null where it can't, as when run from sources. */
  startAtLogin: boolean | null
  /** Keeps a copy of the calendar for each day. */
  dailyCopy: boolean
  /** The day the newest copy is from, such as 2026-12-31. */
  lastCopy: string | null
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
   * Shows a reminder that does something when pressed, also after the app was
   * quit, which the notifications a page can show by itself don't.
   */
  notify(reminder: Shown): Promise<void>
  /** What was pressed since the last time. */
  takePressed(): Promise<Pressed[]>
  /** Calls `listener` when there is some to take; gives a way to stop. */
  onPressed(listener: () => void): () => void
  choices(): Promise<DesktopChoices>
  /** Changes some of the choices and gives them all as they are now. */
  choose(
    change: Partial<Omit<DesktopChoices, 'lastCopy'>>,
  ): Promise<DesktopChoices>
  /** Whether today still needs its copy. */
  copyDue(): Promise<boolean>
  /** Keeps `backup`, a file as Export makes it, as the copy of today. */
  keepCopy(backup: string): Promise<void>
  /** Opens the folder the copies are in. */
  showCopies(): Promise<void>
}

/** Set in the desktop app only. */
export const desktop = (globalThis as { desktop?: Desktop }).desktop
