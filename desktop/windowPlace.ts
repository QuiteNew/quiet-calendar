import { readFileSync, writeFileSync } from 'node:fs'

export interface Box {
  x: number
  y: number
  width: number
  height: number
}

export interface Place extends Partial<Pick<Box, 'x' | 'y'>> {
  width: number
  height: number
  maximized: boolean
}

export const SMALLEST = { width: 360, height: 480 }
const FIRST: Place = { width: 1200, height: 820, maximized: false }
/** This much of the window's top edge has to be on a screen to drag it by. */
const GRIP = 80

const isWhole = (v: unknown): v is number => Number.isInteger(v)

/**
 * Where the window opens: where it was left, as long as that still is on one
 * of the `screens`, which may have been unplugged since. Without a place the
 * system picks one.
 */
export function placeFrom(saved: unknown, screens: Box[]): Place {
  if (typeof saved !== 'object' || saved === null) return FIRST
  const { x, y, width, height, maximized } = saved as Record<string, unknown>
  if (!isWhole(width) || !isWhole(height)) return FIRST
  const size = {
    width: Math.max(width, SMALLEST.width),
    height: Math.max(height, SMALLEST.height),
    maximized: maximized === true,
  }
  if (!isWhole(x) || !isWhole(y)) return size
  const reachable = screens.some(
    (s) =>
      x + size.width >= s.x + GRIP &&
      x <= s.x + s.width - GRIP &&
      y >= s.y - 10 &&
      y <= s.y + s.height - GRIP,
  )
  return reachable ? { ...size, x, y } : size
}

export function readPlace(file: string, screens: Box[]): Place {
  try {
    return placeFrom(JSON.parse(readFileSync(file, 'utf8')), screens)
  } catch {
    return FIRST
  }
}

export function savePlace(file: string, place: Place): void {
  try {
    writeFileSync(file, JSON.stringify(place))
  } catch (error) {
    console.warn("Couldn't save where the window was:", error)
  }
}
