/**
 * The colours a habit, a reminder or a time block can have of its own. Their
 * shades live in index.css.
 */
export const COLOURS = [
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
 * The value for data-hue on what shows something. Left out without a colour,
 * and for one only a newer version knows, so it takes the app's.
 */
export const hueOf = ({ colour }: { colour?: string }) =>
  COLOURS.find((x) => x.id === colour)?.id
