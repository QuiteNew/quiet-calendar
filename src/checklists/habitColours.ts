import type { ChecklistItem } from '../calendar/types.ts'

/** What the habit form sets besides the name. */
export type HabitFields = Pick<
  ChecklistItem,
  'track' | 'days' | 'colour' | 'reminders' | 'pauses' | 'streak' | 'rewards'
>

/** The colours a habit can have of its own. Their shades live in index.css. */
export const HABIT_COLOURS = [
  { id: 'green', name: 'Green' },
  { id: 'teal', name: 'Teal' },
  { id: 'blue', name: 'Blue' },
  { id: 'plum', name: 'Plum' },
  { id: 'rose', name: 'Rose' },
  { id: 'clay', name: 'Clay' },
  { id: 'amber', name: 'Amber' },
  { id: 'graphite', name: 'Graphite' },
]

/**
 * The value for data-hue on what shows `habit`. Left out without a colour,
 * and for one only a newer version knows, so it takes the app's.
 */
export const hueOf = (habit: Pick<ChecklistItem, 'colour'>) =>
  HABIT_COLOURS.find((x) => x.id === habit.colour)?.id
