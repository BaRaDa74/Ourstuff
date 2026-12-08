import { queueAdd, queueAll, queueCount, queueDelete } from './db'
import type { InsertTable } from '../lib/types'

export interface Mutation {
  seq?: number
  table: InsertTable
  kind: 'insert' | 'update' | 'delete'
  rowId: string
  row?: Record<string, unknown>
  patch?: Record<string, unknown>
  spaceId: string
  at?: number
}

/** Queueing never throws: a change the browser cannot persist is still tried once. */
export async function enqueue(mutation: Omit<Mutation, 'seq'>): Promise<void> {
  try {
    await queueAdd(mutation)
  } catch {
    // fall through; the flush below will report the real failure
  }
}

export async function pendingMutations(): Promise<Mutation[]> {
  return queueAll<Mutation>()
}

export async function mutationCount(): Promise<number> {
  return queueCount()
}

export async function dropMutation(mutation: Mutation): Promise<void> {
  if (mutation.seq === undefined) return
  await queueDelete(mutation.seq)
}

/** Replays queued writes in order. Stops on the first network-style failure. */
export async function drain(
  apply: (mutation: Mutation) => Promise<void>,
  options: { isPermanent: (error: unknown) => boolean },
): Promise<{ applied: number; blocked: boolean; rejected: string | null }> {
  let applied = 0
  let blocked = false
  let rejected: string | null = null

  for (;;) {
    const queue = await pendingMutations()
    const next = queue[0]
    if (!next) break

    try {
      await apply(next)
      await dropMutation(next)
      applied += 1
    } catch (error) {
      if (options.isPermanent(error)) {
        await dropMutation(next)
        rejected = error instanceof Error ? error.message : 'That change was refused.'
        continue
      }
      blocked = true
      break
    }
  }

  return { applied, blocked, rejected }
}
