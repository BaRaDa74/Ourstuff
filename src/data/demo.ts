import { nowIso, uid } from '../lib/id'
import type { FileRow, InsertTable, Invite, Item, List, Member, Note, Space, Table } from '../lib/types'
import type { Change, RelayApi } from './api'

const SPACE_ID = 'demo-space'
const USER_ID = 'demo-me'

/**
 * Same interface as the live client, held in memory with seed data. It exists so
 * the screens can be built, reviewed and tried before a project is wired up.
 */
export function createDemoApi(): RelayApi {
  const now = nowIso()
  const space: Space = { id: SPACE_ID, name: 'Household', created_by: USER_ID, created_at: now }

  const lists: List[] = [
    {
      id: 'demo-groceries',
      space_id: SPACE_ID,
      name: 'Groceries',
      kind: 'shopping',
      columns: [{ key: 'qty', label: 'Qty', type: 'text' }],
      position: 1000,
      created_at: now,
      updated_at: now,
      deleted_at: null,
    },
    {
      id: 'demo-jobs',
      space_id: SPACE_ID,
      name: 'Weekend jobs',
      kind: 'checklist',
      columns: [],
      position: 2000,
      created_at: now,
      updated_at: now,
      deleted_at: null,
    },
  ]

  const items: Item[] = [
    ['Oat milk', 'demo-groceries', false, 1000, { qty: '2' }],
    ['Sourdough', 'demo-groceries', true, 2000, {}],
    ['Coffee beans', 'demo-groceries', false, 3000, { qty: '1 bag' }],
    ['Limes', 'demo-groceries', false, 4000, {}],
    ['Fix the gate hinge', 'demo-jobs', false, 1000, {}],
    ['Water the plants', 'demo-jobs', true, 2000, {}],
  ].map(([title, listId, done, position, data]) => ({
    id: uid(),
    list_id: listId as string,
    title: title as string,
    done: done as boolean,
    position: position as number,
    data: data as Record<string, unknown>,
    created_at: now,
    updated_at: now,
    updated_by: USER_ID,
    deleted_at: null,
  }))

  const notes: Note[] = [
    {
      id: uid(),
      space_id: SPACE_ID,
      title: 'Nursery delivery',
      body: 'Friday between 9 and 12.\n\nAsk for the side gate — the bell is broken.',
      position: 1000,
      created_at: now,
      updated_at: now,
      deleted_at: null,
    },
  ]

  const files: FileRow[] = []

  const members: Member[] = [
    {
      space_id: SPACE_ID,
      user_id: USER_ID,
      role: 'owner',
      label: null,
      display_name: 'You',
      joined_at: now,
      last_seen_at: now,
    },
    {
      space_id: SPACE_ID,
      user_id: 'demo-partner',
      role: 'member',
      label: null,
      display_name: 'Sam',
      joined_at: now,
      last_seen_at: new Date(Date.now() - 1000 * 60 * 12).toISOString(),
    },
  ]

  const objectUrls = new Map<string, string>()

  const api: RelayApi = {
    mode: 'demo',
    userId: USER_ID,

    async listSpaces() {
      return [space]
    },

    async loadSpace() {
      return {
        space,
        lists: lists.filter((list) => !list.deleted_at),
        notes: notes.filter((note) => !note.deleted_at),
        items: items.filter((item) => !item.deleted_at),
        files: files.filter((file) => !file.deleted_at),
        members,
      }
    },

    async createSpace() {
      return space
    },

    async redeemInvite() {
      return SPACE_ID
    },

    async createInvite(): Promise<Invite> {
      return {
        code: 'DEMO1234AB',
        space_id: SPACE_ID,
        expires_at: new Date(Date.now() + 7 * 86_400_000).toISOString(),
        max_uses: 20,
        uses: 0,
      }
    },

    async insert(table: InsertTable, row: Record<string, unknown>) {
      const stamp = nowIso()
      if (table === 'items') items.push({ ...(row as unknown as Item), updated_at: stamp })
      if (table === 'lists') lists.push(row as unknown as List)
      if (table === 'notes') notes.push(row as unknown as Note)
      if (table === 'files') files.push(row as unknown as FileRow)
    },

    async update(table: Table, id: string, patch: Record<string, unknown>) {
      const stamp = nowIso()
      const apply = <T extends { id: string; updated_at?: string }>(rows: T[]) => {
        const index = rows.findIndex((row) => row.id === id)
        if (index >= 0) rows[index] = { ...rows[index], ...patch, updated_at: stamp } as T
      }
      if (table === 'items') apply(items)
      if (table === 'lists') apply(lists)
      if (table === 'notes') apply(notes)
      if (table === 'spaces' && id === space.id) Object.assign(space, patch)
      if (table === 'files') {
        const index = files.findIndex((row) => row.id === id)
        if (index >= 0) files[index] = { ...files[index], ...patch } as FileRow
      }
    },

    async softDelete(table: Table, id: string) {
      await api.update(table, id, { deleted_at: nowIso() })
    },

    async renameSpace(_spaceId: string, name: string) {
      space.name = name
    },

    async setDisplayName(name: string) {
      const me = members.find((member) => member.user_id === USER_ID)
      if (me) me.display_name = name
    },

    async removeMember(_spaceId: string, userId: string) {
      const index = members.findIndex((member) => member.user_id === userId)
      if (index >= 0) members.splice(index, 1)
    },

    async uploadFile(spaceId: string, file: File, itemId: string | null): Promise<FileRow> {
      const path = `demo/${uid()}-${file.name}`
      objectUrls.set(path, URL.createObjectURL(file))
      const row: FileRow = {
        id: uid(),
        space_id: spaceId,
        item_id: itemId,
        name: file.name,
        path,
        size: file.size,
        mime: file.type || null,
        created_at: nowIso(),
        deleted_at: null,
      }
      files.unshift(row)
      return row
    },

    async fileUrl(path: string) {
      return objectUrls.get(path) ?? '#'
    },

    async deleteFile(row: FileRow) {
      const index = files.findIndex((file) => file.id === row.id)
      if (index >= 0) files.splice(index, 1)
    },

    subscribe(_spaceId: string, _onChange: (change: Change) => void) {
      return () => {}
    },

    async touch() {},

    async signOut() {},
  }

  return api
}
