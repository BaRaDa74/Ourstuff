export const STEP = 1000
const MIN_GAP = 0.001

export function endPosition(positions: number[]): number {
  if (positions.length === 0) return STEP
  return Math.max(...positions) + STEP
}

/** A position strictly between two neighbours, or null when the gap is too tight to split. */
export function betweenPosition(after: number | null, before: number | null): number | null {
  if (after === null && before === null) return STEP
  if (after === null) return before! - STEP
  if (before === null) return after + STEP
  if (before - after < MIN_GAP * 2) return null
  return after + (before - after) / 2
}

/** Even spacing that keeps the current order, used when a gap cannot be split. */
export function rebalanced(count: number): number[] {
  return Array.from({ length: count }, (_, index) => (index + 1) * STEP)
}

export function sortByPosition<T extends { position: number; created_at?: string }>(rows: T[]): T[] {
  return [...rows].sort((a, b) => a.position - b.position || (a.created_at ?? '').localeCompare(b.created_at ?? ''))
}
