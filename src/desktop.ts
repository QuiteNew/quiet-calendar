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
}

/** Set in the desktop app only. */
export const desktop = (globalThis as { desktop?: Desktop }).desktop
