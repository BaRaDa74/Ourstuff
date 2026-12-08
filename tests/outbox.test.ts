import { describe, expect, test } from 'bun:test'
import { drain, enqueue, mutationCount, pendingMutations } from '../src/data/outbox'
import { ApiError, isPermanent } from '../src/data/api'

async function clear() {
  for (const mutation of await pendingMutations()) {
    await drain(async () => {}, { isPermanent: () => false })
    if (await mutationCount() === 0) break
    await enqueue({ ...mutation, spaceId: mutation.spaceId })
  }
  while ((await mutationCount()) > 0) {
    await drain(async () => {}, { isPermanent: () => false })
  }
}

describe('outbox', () => {
  test('replays writes in the order they were queued', async () => {
    await clear()
    await enqueue({ table: 'items', kind: 'insert', rowId: 'a', spaceId: 's1', at: 1 })
    await enqueue({ table: 'items', kind: 'update', rowId: 'a', patch: { done: true }, spaceId: 's1', at: 2 })
    await enqueue({ table: 'items', kind: 'delete', rowId: 'a', spaceId: 's1', at: 3 })

    const seen: string[] = []
    const result = await drain(
      async (mutation) => {
        seen.push(`${mutation.kind}:${mutation.rowId}`)
      },
      { isPermanent },
    )

    expect(seen).toEqual(['insert:a', 'update:a', 'delete:a'])
    expect(result.blocked).toBe(false)
    expect(result.rejected).toBeNull()
    expect(await mutationCount()).toBe(0)
  })

  test('stops on a network failure and keeps everything queued', async () => {
    await clear()
    await enqueue({ table: 'items', kind: 'insert', rowId: 'b', spaceId: 's1', at: 4 })
    await enqueue({ table: 'items', kind: 'insert', rowId: 'c', spaceId: 's1', at: 5 })

    let attempts = 0
    const result = await drain(
      async () => {
        attempts += 1
        throw new TypeError('Failed to fetch')
      },
      { isPermanent },
    )

    expect(attempts).toBe(1)
    expect(result.blocked).toBe(true)
    expect(await mutationCount()).toBe(2)

    await clear()
    expect(await mutationCount()).toBe(0)
  })

  test('drops a write the server refuses, and carries on', async () => {
    await clear()
    await enqueue({ table: 'items', kind: 'update', rowId: 'd', spaceId: 's1', at: 6 })
    await enqueue({ table: 'items', kind: 'insert', rowId: 'e', spaceId: 's1', at: 7 })

    const seen: string[] = []
    const result = await drain(
      async (mutation) => {
        if (mutation.rowId === 'd') throw new ApiError('permission denied', 403, '42501')
        seen.push(mutation.rowId)
      },
      { isPermanent },
    )

    expect(result.rejected).toBe('permission denied')
    expect(seen).toEqual(['e'])
    expect(await mutationCount()).toBe(0)
  })

  test('rate limits and server errors are treated as temporary', () => {
    expect(isPermanent(new ApiError('slow down', 429))).toBe(false)
    expect(isPermanent(new ApiError('boom', 503))).toBe(false)
    expect(isPermanent(new TypeError('Failed to fetch'))).toBe(false)
    expect(isPermanent(new ApiError('no', 401))).toBe(true)
  })
})
