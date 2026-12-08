export type ColumnType = 'text' | 'number' | 'date' | 'check' | 'link'

export interface ColumnDef {
  key: string
  label: string
  type: ColumnType
}

export interface Space {
  id: string
  name: string
  created_by: string
  created_at: string
}

export interface Member {
  space_id: string
  user_id: string
  role: 'owner' | 'member'
  label: string | null
  display_name: string | null
  joined_at: string
  last_seen_at: string
}

export interface List {
  id: string
  space_id: string
  name: string
  kind: string
  columns: ColumnDef[]
  position: number
  created_at: string
  updated_at: string
  deleted_at: string | null
}

export interface Item {
  id: string
  list_id: string
  title: string
  done: boolean
  position: number
  data: Record<string, unknown>
  created_at: string
  updated_at: string
  updated_by: string | null
  deleted_at: string | null
}

export interface Note {
  id: string
  space_id: string
  title: string
  body: string
  position: number
  created_at: string
  updated_at: string
  deleted_at: string | null
}

export interface FileRow {
  id: string
  space_id: string
  item_id: string | null
  name: string
  path: string
  size: number | null
  mime: string | null
  created_at: string
  deleted_at: string | null
}

export interface Invite {
  code: string
  space_id: string
  expires_at: string | null
  max_uses: number
  uses: number
}

export interface SpaceData {
  space: Space
  lists: List[]
  notes: Note[]
  items: Item[]
  files: FileRow[]
  members: Member[]
}

export type Table = 'spaces' | 'lists' | 'items' | 'notes' | 'files'
export type InsertTable = 'lists' | 'items' | 'notes' | 'files'
