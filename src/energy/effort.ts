import type { Effort } from '../calendar/types.ts'

/** How much an entry can take, in the order the form has them. */
export const EFFORTS: { value: Effort; label: string }[] = [
  { value: 'little', label: 'A little' },
  { value: 'some', label: 'Some' },
  { value: 'lot', label: 'A lot' },
]

/** "Takes a lot", or '' for an entry that doesn't say. */
export function effortLabel(effort: Effort | undefined): string {
  const known = EFFORTS.find((x) => x.value === effort)
  return known ? `takes ${known.label.toLowerCase()}` : ''
}

/** How much is said by "a little", "some" or "a lot" at `words[at]`. */
export function effortAt(
  words: string[],
  at: number,
): { effort: Effort; end: number } | null {
  for (const { value, label } of EFFORTS) {
    const said = label.toLowerCase().split(' ')
    const end = at + said.length
    if (said.join(' ') === words.slice(at, end).join(' ')) {
      return { effort: value, end }
    }
  }
  return null
}
