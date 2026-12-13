import type { Change } from './store.ts'

export const MAX_CHANGES = 1000

/** Checks a sync request body. Returns the parsed request or an error message. */
export function parseSyncRequest(
  body: unknown,
): { since: number; changes: Change[] } | string {
  if (typeof body !== 'object' || body === null)
    return 'Expected a JSON object.'
  const { since, changes } = body as Record<string, unknown>
  if (!Number.isInteger(since) || (since as number) < 0) {
    return '"since" must be a whole number of 0 or more.'
  }
  if (!Array.isArray(changes)) return '"changes" must be a list.'
  if (changes.length > MAX_CHANGES) {
    return `Send at most ${MAX_CHANGES} changes at a time.`
  }
  for (const c of changes) {
    const problem = checkChange(c)
    if (problem) return problem
  }
  return { since: since as number, changes: changes as Change[] }
}

function checkChange(c: unknown): string | null {
  if (typeof c !== 'object' || c === null)
    return 'Each change must be an object.'
  const { id, kind, data, updatedAt, deleted } = c as Record<string, unknown>
  if (typeof id !== 'string' || id.length === 0 || id.length > 100) {
    return 'Each change needs an "id" of 1 to 100 characters.'
  }
  if (kind !== 'reminder' && kind !== 'block') {
    return '"kind" must be "reminder" or "block".'
  }
  if (typeof updatedAt !== 'number' || !Number.isFinite(updatedAt)) {
    return '"updatedAt" must be a number.'
  }
  if (typeof deleted !== 'boolean') return '"deleted" must be true or false.'
  if (!deleted && (typeof data !== 'object' || data === null)) {
    return '"data" must be an object unless the entry was deleted.'
  }
  return null
}
