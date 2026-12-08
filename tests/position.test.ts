import { describe, expect, test } from 'bun:test'
import { betweenPosition, endPosition, rebalanced, sortByPosition, STEP } from '../src/lib/position'

describe('positions', () => {
  test('appends after the last sibling', () => {
    expect(endPosition([])).toBe(STEP)
    expect(endPosition([1000, 3000])).toBe(4000)
  })

  test('splits a gap in half', () => {
    expect(betweenPosition(1000, 2000)).toBe(1500)
    expect(betweenPosition(null, 1000)).toBe(0)
    expect(betweenPosition(1000, null)).toBe(2000)
  })

  test('refuses to split a gap that is too tight', () => {
    expect(betweenPosition(1000, 1000.001)).toBeNull()
  })

  test('rebalanced keeps the order it was given', () => {
    expect(rebalanced(3)).toEqual([1000, 2000, 3000])
  })

  test('sorting falls back to creation time on ties', () => {
    const rows = [
      { id: 'b', position: 1000, created_at: '2026-01-02T00:00:00Z' },
      { id: 'a', position: 1000, created_at: '2026-01-01T00:00:00Z' },
    ]
    expect(sortByPosition(rows).map((row) => row.id)).toEqual(['a', 'b'])
  })
})
