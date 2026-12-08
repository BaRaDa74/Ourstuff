// A deliberately small IndexedDB wrapper: one key/value store for cached
// screens and one auto-incrementing store for the write queue. If the browser
// refuses IndexedDB (some private modes do), everything falls back to memory so
// the app still runs for the session.

type StoreName = 'kv' | 'outbox'

const DB_NAME = 'relay'
const DB_VERSION = 1

let openPromise: Promise<IDBDatabase> | null = null
let unavailable = false
let memorySeq = 1
const memory: Record<StoreName, Map<IDBValidKey, unknown>> = {
  kv: new Map(),
  outbox: new Map(),
}

function openDb(): Promise<IDBDatabase> {
  if (!openPromise) {
    openPromise = new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open(DB_NAME, DB_VERSION)
      request.onupgradeneeded = () => {
        const db = request.result
        if (!db.objectStoreNames.contains('kv')) db.createObjectStore('kv')
        if (!db.objectStoreNames.contains('outbox')) {
          db.createObjectStore('outbox', { keyPath: 'seq', autoIncrement: true })
        }
      }
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error ?? new Error('IndexedDB failed'))
      request.onblocked = () => reject(new Error('IndexedDB blocked'))
    }).catch((error) => {
      unavailable = true
      throw error
    })
  }
  return openPromise
}

async function withStore<T>(
  store: StoreName,
  mode: IDBTransactionMode,
  run: (objectStore: IDBObjectStore) => IDBRequest<T> | void,
): Promise<T | undefined> {
  const db = await openDb()
  return new Promise<T | undefined>((resolve, reject) => {
    const tx = db.transaction(store, mode)
    const objectStore = tx.objectStore(store)
    let request: IDBRequest<T> | void
    try {
      request = run(objectStore)
    } catch (error) {
      reject(error)
      return
    }
    tx.oncomplete = () => resolve(request ? request.result : undefined)
    tx.onerror = () => reject(tx.error ?? new Error('IndexedDB transaction failed'))
    tx.onabort = () => reject(tx.error ?? new Error('IndexedDB transaction aborted'))
  })
}

export async function kvGet<T>(key: string): Promise<T | null> {
  if (unavailable || typeof indexedDB === 'undefined') {
    return (memory.kv.get(key) as T | undefined) ?? null
  }
  try {
    const value = await withStore<unknown>('kv', 'readonly', (store) => store.get(key))
    return (value as T | undefined) ?? null
  } catch {
    unavailable = true
    return (memory.kv.get(key) as T | undefined) ?? null
  }
}

export async function kvSet(key: string, value: unknown): Promise<void> {
  if (unavailable || typeof indexedDB === 'undefined') {
    memory.kv.set(key, value)
    return
  }
  try {
    await withStore('kv', 'readwrite', (store) => {
      store.put(value, key)
    })
  } catch {
    unavailable = true
    memory.kv.set(key, value)
  }
}

export async function queueAdd(value: unknown): Promise<number> {
  if (unavailable || typeof indexedDB === 'undefined') {
    const seq = memorySeq++
    memory.outbox.set(seq, { ...(value as object), seq })
    return seq
  }
  try {
    const seq = await withStore<IDBValidKey>('outbox', 'readwrite', (store) => store.add(value))
    return Number(seq)
  } catch {
    unavailable = true
    const seq = memorySeq++
    memory.outbox.set(seq, { ...(value as object), seq })
    return seq
  }
}

export async function queueAll<T>(): Promise<T[]> {
  if (unavailable || typeof indexedDB === 'undefined') {
    return [...memory.outbox.values()] as T[]
  }
  try {
    const rows = await withStore<T[]>('outbox', 'readonly', (store) => store.getAll() as IDBRequest<T[]>)
    return (rows ?? []).sort(
      (a, b) => Number((a as { seq?: number }).seq) - Number((b as { seq?: number }).seq),
    )
  } catch {
    unavailable = true
    return [...memory.outbox.values()] as T[]
  }
}

export async function queueDelete(seq: number): Promise<void> {
  if (unavailable || typeof indexedDB === 'undefined') {
    memory.outbox.delete(seq)
    return
  }
  try {
    await withStore('outbox', 'readwrite', (store) => {
      store.delete(seq)
    })
  } catch {
    memory.outbox.delete(seq)
  }
}

export async function queueCount(): Promise<number> {
  if (unavailable || typeof indexedDB === 'undefined') return memory.outbox.size
  try {
    const count = await withStore<number>('outbox', 'readonly', (store) => store.count())
    return count ?? 0
  } catch {
    unavailable = true
    return memory.outbox.size
  }
}
