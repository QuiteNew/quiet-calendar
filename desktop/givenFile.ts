import { readFileSync, statSync } from 'node:fs'
import { basename, extname, resolve } from 'node:path'

/** Far more than years of entries take. */
const LARGEST = 64 * 1024 * 1024

/**
 * The calendar or backup file among the words the app was started with, as
 * when a file is opened with it, or null. Everything else, such as switches
 * of its own, is passed over, and so is a file it can't read.
 */
export function givenFile(
  args: string[],
  folder: string,
): { name: string; bytes: Uint8Array } | null {
  for (const arg of args) {
    if (arg.startsWith('-')) continue
    if (!['.ics', '.json'].includes(extname(arg).toLowerCase())) continue
    const path = resolve(folder, arg)
    try {
      const info = statSync(path)
      if (!info.isFile() || info.size > LARGEST) continue
      return { name: basename(path), bytes: new Uint8Array(readFileSync(path)) }
    } catch {
      continue
    }
  }
  return null
}
