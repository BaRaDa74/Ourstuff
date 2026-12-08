import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import { CONFIGURED } from '../config'
import { connectLive, isPermanent, isSchemaMissing, type Change, type RelayApi } from '../data/api'
import { createDemoApi } from '../data/demo'
import { kvGet, kvSet } from '../data/db'
import { drain, enqueue, mutationCount, type Mutation } from '../data/outbox'
import { clampTitle, nowIso, uid } from '../lib/id'
import { betweenPosition, endPosition, rebalanced } from '../lib/position'
import type { ColumnDef, FileRow, Invite, Item, List, Member, Note, Space, SpaceData } from '../lib/types'

export type Phase = 'boot' | 'setup' | 'sql' | 'welcome' | 'ready' | 'error'

export interface State {
  phase: Phase
  message: string | null
  notice: string | null
  busy: boolean
  userId: string
  displayName: string
  spaces: Space[]
  space: Space | null
  lists: List[]
  items: Item[]
  notes: Note[]
  files: FileRow[]
  members: Member[]
  pending: number
  blocked: boolean
  lastSync: number | null
  demo: boolean
}

const initialState: State = {
  phase: 'boot',
  message: null,
  notice: null,
  busy: false,
  userId: '',
  displayName: '',
  spaces: [],
  space: null,
  lists: [],
  items: [],
  notes: [],
  files: [],
  members: [],
  pending: 0,
  blocked: false,
  lastSync: null,
  demo: false,
}

function messageOf(error: unknown): string {
  if (error instanceof Error && error.message) return error.message
  return 'Something went wrong.'
}

function mergeRow<T extends { id: string; updated_at?: string }>(rows: T[], row: T): T[] {
  const index = rows.findIndex((existing) => existing.id === row.id)
  if (index === -1) return [...rows, row]
  const current = rows[index]
  if (current.updated_at && row.updated_at && row.updated_at < current.updated_at) return rows
  const next = [...rows]
  next[index] = { ...current, ...row }
  return next
}

function inSpace(data: SpaceData): Partial<State> {
  return {
    space: data.space,
    lists: data.lists,
    items: data.items,
    notes: data.notes,
    files: data.files,
    members: data.members,
  }
}

export interface Store extends State {
  createSpace(name: string): Promise<void>
  joinSpace(code: string): Promise<void>
  openSpace(id: string): Promise<void>
  closeSpace(): void
  addList(input: { name: string; kind: string; columns: ColumnDef[] }): void
  renameList(id: string, name: string): void
  deleteList(id: string): void
  addItem(listId: string, title: string): void
  patchItem(id: string, patch: Partial<Item>): void
  toggleItem(id: string): void
  deleteItem(id: string): void
  moveItem(id: string, delta: number): void
  addNote(): string
  patchNote(id: string, patch: Partial<Note>): void
  deleteNote(id: string): void
  upload(file: File, itemId?: string | null): Promise<void>
  removeFile(row: FileRow): Promise<void>
  openFile(row: FileRow): Promise<void>
  removeMember(userId: string): Promise<void>
  renameSpace(name: string): Promise<void>
  setDisplayName(name: string): Promise<void>
  makeInvite(): Promise<Invite | null>
  syncNow(): Promise<void>
  forgetDevice(): Promise<void>
  enterDemo(): Promise<void>
  dismissNotice(): void
}

const StoreContext = createContext<Store | null>(null)

export function useStore(): Store {
  const store = useContext(StoreContext)
  if (!store) throw new Error('Store is missing')
  return store
}

export function StoreProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<State>(initialState)
  const stateRef = useRef<State>(initialState)
  const apiRef = useRef<RelayApi | null>(null)
  const unsubscribeRef = useRef<(() => void) | null>(null)
  const flushingRef = useRef(false)

  const update = useCallback((change: (previous: State) => State) => {
    const next = change(stateRef.current)
    stateRef.current = next
    setState(next)
  }, [])

  const applyMutation = useCallback(async (mutation: Mutation) => {
    const api = apiRef.current
    if (!api) throw new Error('Not connected')

    if (mutation.kind === 'insert') {
      await api.insert(mutation.table, mutation.row ?? {})
    } else if (mutation.kind === 'update') {
      await api.update(mutation.table, mutation.rowId, mutation.patch ?? {})
    } else {
      await api.softDelete(mutation.table, mutation.rowId)
    }
  }, [])

  const flush = useCallback(async () => {
    if (flushingRef.current) return
    flushingRef.current = true
    try {
      const result = await drain(applyMutation, { isPermanent })
      update((previous) => ({
        ...previous,
        blocked: result.blocked,
        notice: result.rejected ?? previous.notice,
        lastSync: result.applied > 0 ? Date.now() : previous.lastSync,
      }))
    } finally {
      flushingRef.current = false
      const pending = await mutationCount()
      update((previous) => ({ ...previous, pending }))
    }
  }, [applyMutation, update])

  const push = useCallback(
    (mutation: Omit<Mutation, 'seq'>) => {
      void (async () => {
        await enqueue(mutation)
        update((previous) => ({ ...previous, pending: previous.pending + 1 }))
        await flush()
      })()
    },
    [flush, update],
  )

  const handleChange = useCallback(
    (change: Change) => {
      update((previous) => {
        if (change.type === 'remove') {
          if (change.table === 'members') {
            return {
              ...previous,
              members: previous.members.filter((member) => member.user_id !== String(change.row.user_id)),
            }
          }
          return previous
        }

        const row = change.row
        switch (change.table) {
          case 'lists':
            return { ...previous, lists: mergeRow(previous.lists, row as unknown as List) }
          case 'notes':
            return { ...previous, notes: mergeRow(previous.notes, row as unknown as Note) }
          case 'files':
            return { ...previous, files: mergeRow(previous.files, row as unknown as FileRow) }
          case 'items': {
            if (!previous.lists.some((list) => list.id === row.list_id)) return previous
            return { ...previous, items: mergeRow(previous.items, row as unknown as Item) }
          }
          case 'members': {
            const incoming = row as unknown as Member
            const existing = previous.members.find((member) => member.user_id === incoming.user_id)
            const next = existing
              ? { ...existing, ...incoming }
              : { ...incoming, display_name: (incoming as { display_name?: string }).display_name ?? null }
            return {
              ...previous,
              members: [...previous.members.filter((member) => member.user_id !== incoming.user_id), next],
            }
          }
          default:
            return previous
        }
      })
    },
    [update],
  )

  const openSpace = useCallback(
    async (id: string) => {
      const api = apiRef.current
      if (!api) return

      const cached = await kvGet<SpaceData>(`space:${id}`)
      if (cached) update((previous) => ({ ...previous, phase: 'ready', ...inSpace(cached) }))

      try {
        const data = await api.loadSpace(id)
        await kvSet(`space:${id}`, data)
        update((previous) => ({ ...previous, phase: 'ready', ...inSpace(data) }))
        unsubscribeRef.current?.()
        unsubscribeRef.current = api.subscribe(id, handleChange)
        void api.touch(id).catch(() => {})
      } catch (error) {
        if (isSchemaMissing(error)) {
          update((previous) => ({ ...previous, phase: 'sql' }))
        } else {
          update((previous) => ({ ...previous, notice: messageOf(error) }))
        }
      }
    },
    [handleChange, update],
  )

  useEffect(() => {
    let cancelled = false

    async function boot() {
      if (!CONFIGURED) {
        update((previous) => ({ ...previous, phase: 'setup' }))
        return
      }
      try {
        const api = await connectLive()
        if (cancelled) return
        apiRef.current = api

        const storedName = (await kvGet<string>('displayName')) ?? ''
        if (storedName) void api.setDisplayName(storedName).catch(() => {})

        const spaces = await api.listSpaces()
        const pending = await mutationCount()
        if (cancelled) return

        update((previous) => ({
          ...previous,
          userId: api.userId,
          displayName: storedName,
          spaces,
          pending,
          phase: spaces.length > 0 ? 'ready' : 'welcome',
        }))

        if (spaces.length > 0) void openSpace(spaces[0].id)
      } catch (error) {
        if (cancelled) return
        if (isSchemaMissing(error)) {
          update((previous) => ({ ...previous, phase: 'sql' }))
        } else {
          update((previous) => ({ ...previous, phase: 'error', message: messageOf(error) }))
        }
      }
    }

    void boot()
    return () => {
      cancelled = true
    }
  }, [openSpace, update])

  // Retry anything that failed on the network, and whenever the tab wakes up.
  useEffect(() => {
    if (state.pending === 0) return
    const timer = window.setInterval(() => {
      void flush()
    }, 5000)
    return () => window.clearInterval(timer)
  }, [flush, state.pending])

  useEffect(() => {
    const wake = () => void flush()
    const onVisible = () => {
      if (document.visibilityState === 'visible') wake()
    }
    window.addEventListener('online', wake)
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      window.removeEventListener('online', wake)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [flush])

  useEffect(() => {
    if (!state.notice) return
    const timer = window.setTimeout(() => update((previous) => ({ ...previous, notice: null })), 4200)
    return () => window.clearTimeout(timer)
  }, [state.notice, update])

  // Presence: a quiet heartbeat so People shows who was around recently.
  useEffect(() => {
    const spaceId = state.space?.id
    const api = apiRef.current
    if (!spaceId || !api || state.demo) return
    const timer = window.setInterval(() => void api.touch(spaceId).catch(() => {}), 60_000)
    return () => window.clearInterval(timer)
  }, [state.space?.id, state.demo])

  const createSpace = useCallback(
    async (name: string) => {
      const api = apiRef.current
      if (!api) return
      try {
        const space = await api.createSpace(name)
        update((previous) => ({ ...previous, spaces: [...previous.spaces, space], space }))
        await openSpace(space.id)
        const listId = uid()
        const row: List = {
          id: listId,
          space_id: space.id,
          name: 'Groceries',
          kind: 'shopping',
          columns: [{ key: 'qty', label: 'Qty', type: 'text' }],
          position: endPosition([]),
          created_at: nowIso(),
          updated_at: nowIso(),
          deleted_at: null,
        }
        update((previous) => ({ ...previous, lists: [...previous.lists, row] }))
        push({ table: 'lists', kind: 'insert', rowId: row.id, row: row as unknown as Record<string, unknown>, spaceId: space.id })
      } catch (error) {
        update((previous) => ({ ...previous, notice: messageOf(error) }))
      }
    },
    [openSpace, push, update],
  )

  const joinSpace = useCallback(
    async (code: string) => {
      const api = apiRef.current
      if (!api) return
      try {
        const spaceId = await api.redeemInvite(code)
        const spaces = await api.listSpaces()
        update((previous) => ({ ...previous, spaces }))
        await openSpace(spaceId)
      } catch (error) {
        update((previous) => ({ ...previous, notice: messageOf(error) }))
      }
    },
    [openSpace, update],
  )

  const closeSpace = useCallback(() => {
    unsubscribeRef.current?.()
    unsubscribeRef.current = null
    update((previous) => ({
      ...previous,
      space: null,
      lists: [],
      items: [],
      notes: [],
      files: [],
      members: [],
    }))
  }, [update])

  const addList = useCallback(
    (input: { name: string; kind: string; columns: ColumnDef[] }) => {
      const spaceId = stateRef.current.space?.id
      if (!spaceId) return
      const position = endPosition(stateRef.current.lists.map((list) => list.position))
      const row: List = {
        id: uid(),
        space_id: spaceId,
        name: clampTitle(input.name) || 'New list',
        kind: input.kind,
        columns: input.columns,
        position,
        created_at: nowIso(),
        updated_at: nowIso(),
        deleted_at: null,
      }
      update((previous) => ({ ...previous, lists: [...previous.lists, row] }))
      push({ table: 'lists', kind: 'insert', rowId: row.id, row: row as unknown as Record<string, unknown>, spaceId })
    },
    [push, update],
  )

  const renameList = useCallback(
    (id: string, name: string) => {
      const spaceId = stateRef.current.space?.id
      if (!spaceId) return
      const clean = clampTitle(name) || 'Untitled list'
      update((previous) => ({
        ...previous,
        lists: previous.lists.map((list) => (list.id === id ? { ...list, name: clean } : list)),
      }))
      push({ table: 'lists', kind: 'update', rowId: id, patch: { name: clean }, spaceId })
    },
    [push, update],
  )

  const deleteList = useCallback(
    (id: string) => {
      const spaceId = stateRef.current.space?.id
      if (!spaceId) return
      const stamp = nowIso()
      update((previous) => ({
        ...previous,
        lists: previous.lists.map((list) => (list.id === id ? { ...list, deleted_at: stamp } : list)),
      }))
      push({ table: 'lists', kind: 'delete', rowId: id, spaceId })
    },
    [push, update],
  )

  const addItem = useCallback(
    (listId: string, title: string) => {
      const spaceId = stateRef.current.space?.id
      const clean = clampTitle(title)
      if (!spaceId || !clean) return
      const siblings = stateRef.current.items.filter((item) => item.list_id === listId && !item.deleted_at)
      const row: Item = {
        id: uid(),
        list_id: listId,
        title: clean,
        done: false,
        position: endPosition(siblings.map((item) => item.position)),
        data: {},
        created_at: nowIso(),
        updated_at: nowIso(),
        updated_by: stateRef.current.userId,
        deleted_at: null,
      }
      update((previous) => ({ ...previous, items: [...previous.items, row] }))
      push({ table: 'items', kind: 'insert', rowId: row.id, row: row as unknown as Record<string, unknown>, spaceId })
    },
    [push, update],
  )

  const patchItem = useCallback(
    (id: string, patch: Partial<Item>) => {
      const spaceId = stateRef.current.space?.id
      if (!spaceId) return
      const stamped = { ...patch, updated_at: nowIso() }
      update((previous) => ({
        ...previous,
        items: previous.items.map((item) => (item.id === id ? { ...item, ...stamped } : item)),
      }))
      push({ table: 'items', kind: 'update', rowId: id, patch: stamped as Record<string, unknown>, spaceId })
    },
    [push, update],
  )

  const toggleItem = useCallback(
    (id: string) => {
      const item = stateRef.current.items.find((candidate) => candidate.id === id)
      if (!item) return
      patchItem(id, { done: !item.done })
    },
    [patchItem],
  )

  const deleteItem = useCallback(
    (id: string) => {
      const spaceId = stateRef.current.space?.id
      if (!spaceId) return
      const stamp = nowIso()
      update((previous) => ({
        ...previous,
        items: previous.items.map((item) => (item.id === id ? { ...item, deleted_at: stamp } : item)),
      }))
      push({ table: 'items', kind: 'delete', rowId: id, spaceId })
    },
    [push, update],
  )

  const moveItem = useCallback(
    (id: string, delta: number) => {
      const spaceId = stateRef.current.space?.id
      const item = stateRef.current.items.find((candidate) => candidate.id === id)
      if (!spaceId || !item) return

      const siblings = stateRef.current.items
        .filter((candidate) => candidate.list_id === item.list_id && !candidate.deleted_at)
        .sort((a, b) => a.position - b.position)
      const index = siblings.findIndex((candidate) => candidate.id === id)
      const target = index + delta
      if (target < 0 || target >= siblings.length) return

      const others = siblings.filter((candidate) => candidate.id !== id)
      const before = others[target - 1] ?? null
      const after = others[target] ?? null

      const updates: { id: string; position: number }[] = []
      const position = betweenPosition(before?.position ?? null, after?.position ?? null)

      if (position === null) {
        const spread = rebalanced(siblings.length)
        others.splice(target, 0, item)
        others.forEach((candidate, order) => {
          const next = spread[order] ?? (order + 1) * 1000
          if (candidate.position !== next) updates.push({ id: candidate.id, position: next })
        })
        update((previous) => {
          const map = new Map(updates.map((entry) => [entry.id, entry.position]))
          return {
            ...previous,
            items: previous.items.map((candidate) =>
              map.has(candidate.id) ? { ...candidate, position: map.get(candidate.id)! } : candidate,
            ),
          }
        })
      } else {
        updates.push({ id, position })
        update((previous) => ({
          ...previous,
          items: previous.items.map((candidate) =>
            candidate.id === id ? { ...candidate, position } : candidate,
          ),
        }))
      }

      for (const entry of updates) {
        push({ table: 'items', kind: 'update', rowId: entry.id, patch: { position: entry.position }, spaceId })
      }
    },
    [push, update],
  )

  const addNote = useCallback((): string => {
    const spaceId = stateRef.current.space?.id
    if (!spaceId) return ''
    const position = endPosition(stateRef.current.notes.map((note) => note.position))
    const row: Note = {
      id: uid(),
      space_id: spaceId,
      title: 'Untitled note',
      body: '',
      position,
      created_at: nowIso(),
      updated_at: nowIso(),
      deleted_at: null,
    }
    update((previous) => ({ ...previous, notes: [...previous.notes, row] }))
    push({ table: 'notes', kind: 'insert', rowId: row.id, row: row as unknown as Record<string, unknown>, spaceId })
    return row.id
  }, [push, update])

  const patchNote = useCallback(
    (id: string, patch: Partial<Note>) => {
      const spaceId = stateRef.current.space?.id
      if (!spaceId) return
      const stamped = { ...patch, updated_at: nowIso() }
      update((previous) => ({
        ...previous,
        notes: previous.notes.map((note) => (note.id === id ? { ...note, ...stamped } : note)),
      }))
      push({ table: 'notes', kind: 'update', rowId: id, patch: stamped as Record<string, unknown>, spaceId })
    },
    [push, update],
  )

  const deleteNote = useCallback(
    (id: string) => {
      const spaceId = stateRef.current.space?.id
      if (!spaceId) return
      const stamp = nowIso()
      update((previous) => ({
        ...previous,
        notes: previous.notes.map((note) => (note.id === id ? { ...note, deleted_at: stamp } : note)),
      }))
      push({ table: 'notes', kind: 'delete', rowId: id, spaceId })
    },
    [push, update],
  )

  const upload = useCallback(
    async (file: File, itemId: string | null = null) => {
      const api = apiRef.current
      const spaceId = stateRef.current.space?.id
      if (!api || !spaceId) return
      update((previous) => ({ ...previous, busy: true }))
      try {
        const row = await api.uploadFile(spaceId, file, itemId)
        update((previous) => ({ ...previous, files: [row, ...previous.files], busy: false }))
      } catch (error) {
        update((previous) => ({ ...previous, busy: false, notice: messageOf(error) }))
      }
    },
    [update],
  )

  const removeFile = useCallback(
    async (row: FileRow) => {
      const api = apiRef.current
      if (!api) return
      update((previous) => ({ ...previous, files: previous.files.filter((file) => file.id !== row.id) }))
      try {
        await api.deleteFile(row)
      } catch (error) {
        update((previous) => ({ ...previous, notice: messageOf(error) }))
      }
    },
    [update],
  )

  const openFile = useCallback(
    async (row: FileRow) => {
      const api = apiRef.current
      if (!api) return
      try {
        const url = await api.fileUrl(row.path)
        window.open(url, '_blank', 'noopener,noreferrer')
      } catch (error) {
        update((previous) => ({ ...previous, notice: messageOf(error) }))
      }
    },
    [update],
  )

  const removeMember = useCallback(
    async (userId: string) => {
      const api = apiRef.current
      const spaceId = stateRef.current.space?.id
      if (!api || !spaceId) return
      try {
        await api.removeMember(spaceId, userId)
        update((previous) => ({
          ...previous,
          members: previous.members.filter((member) => member.user_id !== userId),
        }))
      } catch (error) {
        update((previous) => ({ ...previous, notice: messageOf(error) }))
      }
    },
    [update],
  )

  const renameSpace = useCallback(
    async (name: string) => {
      const api = apiRef.current
      const space = stateRef.current.space
      const clean = clampTitle(name) || 'Shared space'
      if (!api || !space) return
      update((previous) => ({ ...previous, space: { ...space, name: clean } }))
      try {
        await api.renameSpace(space.id, clean)
        update((previous) => ({
          ...previous,
          spaces: previous.spaces.map((entry) =>
            entry.id === space.id ? { ...entry, name: clean } : entry,
          ),
        }))
      } catch (error) {
        update((previous) => ({ ...previous, notice: messageOf(error) }))
      }
    },
    [update],
  )

  const setDisplayName = useCallback(
    async (name: string) => {
      const api = apiRef.current
      const clean = clampTitle(name, 40)
      update((previous) => ({
        ...previous,
        displayName: clean,
        members: previous.members.map((member) =>
          member.user_id === previous.userId ? { ...member, display_name: clean } : member,
        ),
      }))
      await kvSet('displayName', clean)
      if (!api) return
      try {
        await api.setDisplayName(clean)
      } catch (error) {
        update((previous) => ({ ...previous, notice: messageOf(error) }))
      }
    },
    [update],
  )

  const makeInvite = useCallback(async (): Promise<Invite | null> => {
    const api = apiRef.current
    const spaceId = stateRef.current.space?.id
    if (!api || !spaceId) return null
    try {
      return await api.createInvite(spaceId)
    } catch (error) {
      update((previous) => ({ ...previous, notice: messageOf(error) }))
      return null
    }
  }, [update])

  const syncNow = useCallback(async () => {
    await flush()
    const spaceId = stateRef.current.space?.id
    if (spaceId) await openSpace(spaceId)
    update((previous) => ({ ...previous, lastSync: Date.now() }))
  }, [flush, openSpace, update])

  const forgetDevice = useCallback(async () => {
    unsubscribeRef.current?.()
    unsubscribeRef.current = null
    const api = apiRef.current
    if (api) await api.signOut().catch(() => {})
    window.location.reload()
  }, [])

  const enterDemo = useCallback(async () => {
    const api = createDemoApi()
    apiRef.current = api
    const spaces = await api.listSpaces()
    const first = spaces[0]
    if (!first) return
    const data = await api.loadSpace(first.id)
    update((previous) => ({
      ...previous,
      demo: true,
      phase: 'ready',
      userId: api.userId,
      displayName: 'You',
      spaces,
      ...inSpace(data),
    }))
  }, [update])

  const dismissNotice = useCallback(() => {
    update((previous) => ({ ...previous, notice: null }))
  }, [update])

  const store: Store = {
    ...state,
    createSpace,
    joinSpace,
    openSpace,
    closeSpace,
    addList,
    renameList,
    deleteList,
    addItem,
    patchItem,
    toggleItem,
    deleteItem,
    moveItem,
    addNote,
    patchNote,
    deleteNote,
    upload,
    removeFile,
    openFile,
    removeMember,
    renameSpace,
    setDisplayName,
    makeInvite,
    syncNow,
    forgetDevice,
    enterDemo,
    dismissNotice,
  }

  return <StoreContext.Provider value={store}>{children}</StoreContext.Provider>
}
