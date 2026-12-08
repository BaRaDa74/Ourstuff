import { describe, expect, test } from 'bun:test'
import { timeUntil } from '../src/lib/format'

function fromNow(ms: number): string {
  return new Date(Date.now() + ms).toISOString()
}

describe('timeUntil', () => {
  test('counts forward from now', () => {
    expect(timeUntil(fromNow(7 * 24 * 60 * 60 * 1000))).toBe('in 7d')
    expect(timeUntil(fromNow(3 * 60 * 60 * 1000))).toBe('in 3h')
    expect(timeUntil(fromNow(5 * 60 * 1000))).toBe('in 5m')
    expect(timeUntil(fromNow(20 * 1000))).toBe('in under a minute')
  })

  test('reports a past deadline as expired', () => {
    expect(timeUntil(fromNow(-60 * 1000))).toBe('expired')
  })

  test('falls back when the timestamp is missing or unusable', () => {
    expect(timeUntil(null)).toBe('soon')
    expect(timeUntil('not a date')).toBe('soon')
  })
})
