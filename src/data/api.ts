import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { STORAGE_BUCKET, SUPABASE_KEY, SUPABASE_URL } from '../config'
import { nowIso, uid } from '../lib/id'
import type {
  FileRow,
  InsertTable,
  Invite,
  Item,
  List,
  Member,
  Note,
  Space,
  SpaceData,
  Table,
} from '../lib/types'

export interface Change {
  type: 'upsert' | 'remove'
  table: 'lists' | 'items' | 'notes' | 'files' | 'members'
  row: Record<string, unknown>
}

export interface RelayApi {
  mode: 'live' | 'demo'
  userId: string
  listSpaces(): Promise<Space[]>
  loadSpace(spaceId: string): Promise<SpaceData>
  createSpace(name: string): Promise<Space>
  redeemInvite(code: string): Promise<string>
  createInvite(spaceId: string): Promise<Invite>
  insert(table: InsertTable, row: Record<string, unknown>): Promise<void>
  update(table: Table, id: string, patch: Record<string, unknown>): Promise<void>
  softDelete(table: Table, id: string): Promise<void>
  renameSpace(spaceId: string, name: string): Promise<void>
  setDisplayName(name: string): Promise<void>
  removeMember(spaceId: string, userId: string): Promise<void>
  uploadFile(spaceId: string, file: File, itemId: string | null): Promise<FileRow>
  fileUrl(path: string): Promise<string>
  deleteFile(row: FileRow): Promise<void>
  subscribe(spaceId: string, onChange: (change: Change) => void): () => void
  touch(spaceId: string): Promise<void>
  signOut(): Promise<void>
}

export class ApiError extends Error {
  status: number
  code: string

  constructor(message: string, status = 0, code = '') {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.code = code
  }
}

export function isPermanent(error: unknown): boolean {
  const status = error instanceof ApiError ? error.status : 0
  return status >= 400 && status < 500 && status !== 429
}

export function isSchemaMissing(error: unknown): boolean {
  const error_ = error as { code?: string; message?: string } | null
  const message = String(error_?.message ?? '')
  return (
    error_?.code === 'PGRST205' ||
    error_?.code === '42P01' ||
    /schema cache/i.test(message) ||
    /relation .* does not exist/i.test(message)
  )
}

function unwrap<T>(result: { data: T; error: { message?: string; status?: number; code?: string } | null }): T {
  if (result.error) {
    throw new ApiError(result.error.message ?? 'Request failed', result.error.status ?? 0, result.error.code ?? '')
  }
  return result.data
}

type RealtimePayload = {
  eventType: string
  new: Record<string, unknown>
  old: Record<string, unknown>
}

class LiveApi implements RelayApi {
  readonly mode = 'live' as const

  constructor(
    private readonly client: SupabaseClient,
    readonly userId: string,
  ) {}

  async listSpaces(): Promise<Space[]> {
    const rows = unwrap(await this.client.from('spaces').select('*').order('created_at'))
    return (rows ?? []) as Space[]
  }

  async loadSpace(spaceId: string): Promise<SpaceData> {
    const [space, lists, notes, members, files] = await Promise.all([
      unwrap(await this.client.from('spaces').select('*').eq('id', spaceId).single()),
      unwrap(await this.client.from('lists').select('*').eq('space_id', spaceId).is('deleted_at', null).order('position')),
      unwrap(await this.client.from('notes').select('*').eq('space_id', spaceId).is('deleted_at', null).order('position')),
      unwrap(await this.client.from('space_members').select('*').eq('space_id', spaceId)),
      unwrap(
        await this.client
          .from('files')
          .select('*')
          .eq('space_id', spaceId)
          .is('deleted_at', null)
          .order('created_at', { ascending: false }),
      ),
    ])

    const listRows = (lists ?? []) as List[]
    const memberRows = (members ?? []) as Omit<Member, 'display_name'>[]
    const listIds = listRows.map((list) => list.id)

    const items = listIds.length
      ? ((unwrap(
          await this.client
            .from('items')
            .select('*')
            .in('list_id', listIds)
            .is('deleted_at', null)
            .order('position'),
        ) ?? []) as Item[])
      : []

    const userIds = memberRows.map((member) => member.user_id)
    const profiles = userIds.length
      ? ((unwrap(await this.client.from('profiles').select('id, display_name').in('id', userIds)) ?? []) as {
          id: string
          display_name: string
        }[])
      : []
    const names = new Map(profiles.map((profile) => [profile.id, profile.display_name]))

    return {
      space: space as Space,
      lists: listRows,
      notes: (notes ?? []) as Note[],
      items,
      files: (files ?? []) as FileRow[],
      members: memberRows.map((member) => ({ ...member, display_name: names.get(member.user_id) ?? null })),
    }
  }

  async createSpace(name: string): Promise<Space> {
    return unwrap(await this.client.rpc('create_space', { p_name: name })) as Space
  }

  async redeemInvite(code: string): Promise<string> {
    return unwrap(await this.client.rpc('redeem_invite', { p_code: code })) as string
  }

  async createInvite(spaceId: string): Promise<Invite> {
    return unwrap(
      await this.client.rpc('create_invite', { p_space: spaceId, p_days: 7, p_max_uses: 20 }),
    ) as Invite
  }

  async insert(table: InsertTable, row: Record<string, unknown>): Promise<void> {
    unwrap(await this.client.from(table).insert(row))
  }

  async update(table: Table, id: string, patch: Record<string, unknown>): Promise<void> {
    unwrap(await this.client.from(table).update(patch).eq('id', id))
  }

  async softDelete(table: Table, id: string): Promise<void> {
    unwrap(await this.client.from(table).update({ deleted_at: nowIso() }).eq('id', id))
  }

  async renameSpace(spaceId: string, name: string): Promise<void> {
    unwrap(await this.client.from('spaces').update({ name }).eq('id', spaceId))
  }

  async setDisplayName(name: string): Promise<void> {
    unwrap(
      await this.client
        .from('profiles')
        .upsert({ id: this.userId, display_name: name }, { onConflict: 'id' }),
    )
  }

  async removeMember(spaceId: string, userId: string): Promise<void> {
    unwrap(await this.client.from('space_members').delete().eq('space_id', spaceId).eq('user_id', userId))
  }

  async uploadFile(spaceId: string, file: File, itemId: string | null): Promise<FileRow> {
    const safeName = file.name.replace(/[^\w.\- ]+/g, '_').slice(-80)
    const path = itemId
      ? `${spaceId}/items/${itemId}/${uid()}-${safeName}`
      : `${spaceId}/${uid()}-${safeName}`

    const upload = await this.client.storage
      .from(STORAGE_BUCKET)
      .upload(path, file, { contentType: file.type || 'application/octet-stream', upsert: false })
    if (upload.error) throw new ApiError(upload.error.message, 400, 'storage')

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
    unwrap(await this.client.from('files').insert(row))
    return row
  }

  async fileUrl(path: string): Promise<string> {
    const data = unwrap(await this.client.storage.from(STORAGE_BUCKET).createSignedUrl(path, 3600)) as {
      signedUrl: string
    }
    return data.signedUrl
  }

  async deleteFile(row: FileRow): Promise<void> {
    await this.client.storage.from(STORAGE_BUCKET).remove([row.path])
    unwrap(await this.client.from('files').update({ deleted_at: nowIso() }).eq('id', row.id))
  }

  subscribe(spaceId: string, onChange: (change: Change) => void): () => void {
    const emit = (table: Change['table'], payload: RealtimePayload) => {
      onChange(
        payload.eventType === 'DELETE'
          ? { type: 'remove', table, row: payload.old }
          : { type: 'upsert', table, row: payload.new },
      )
    }

    const channel = this.client
      .channel(`space:${spaceId}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'lists', filter: `space_id=eq.${spaceId}` },
        (payload) => emit('lists', payload as unknown as RealtimePayload),
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'notes', filter: `space_id=eq.${spaceId}` },
        (payload) => emit('notes', payload as unknown as RealtimePayload),
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'files', filter: `space_id=eq.${spaceId}` },
        (payload) => emit('files', payload as unknown as RealtimePayload),
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'space_members', filter: `space_id=eq.${spaceId}` },
        (payload) => emit('members', payload as unknown as RealtimePayload),
      )
      .on('postgres_changes', { event: '*', schema: 'public', table: 'items' }, (payload) =>
        emit('items', payload as unknown as RealtimePayload),
      )
      .subscribe()

    return () => {
      void this.client.removeChannel(channel)
    }
  }

  async touch(spaceId: string): Promise<void> {
    await this.client
      .from('space_members')
      .update({ last_seen_at: nowIso() })
      .eq('space_id', spaceId)
      .eq('user_id', this.userId)
  }

  async signOut(): Promise<void> {
    await this.client.auth.signOut()
  }
}

export async function connectLive(): Promise<RelayApi> {
  const client = createClient(SUPABASE_URL, SUPABASE_KEY, {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: false,
      storageKey: 'relay-auth',
    },
  })

  const { data } = await client.auth.getSession()
  let session = data.session

  if (!session) {
    const { data: signed, error } = await client.auth.signInAnonymously()
    if (error) throw new ApiError(error.message, 400, error.code ?? '')
    session = signed.session
  }

  const userId = session?.user.id
  if (!userId) throw new ApiError('Could not start a session on this device.', 500)

  // Realtime needs the token before the socket authenticates, otherwise row
  // level security sees an anonymous request and drops every event.
  if (session?.access_token) {
    try {
      await client.realtime.setAuth(session.access_token)
    } catch {
      // older clients set this themselves on auth changes
    }
  }

  return new LiveApi(client, userId)
}
