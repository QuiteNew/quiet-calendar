/**
 * The registration of the page's service worker once that is running, which is
 * then the one to show notifications. Undefined where there is none, and where
 * asking for it fails because there can't be one, as in the desktop app.
 */
export async function activeWorker<T extends { active: unknown }>(
  container: { getRegistration(): Promise<T | undefined> } | undefined,
): Promise<T | undefined> {
  try {
    const registration = await container?.getRegistration()
    return registration?.active ? registration : undefined
  } catch {
    return undefined
  }
}
