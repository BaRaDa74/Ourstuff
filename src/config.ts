// The publishable key is public by design: it ships in every copy of this app
// and is only ever able to do what row-level security allows. Never put the
// secret / service_role key here — the app never needs it.
const env = import.meta.env as unknown as Record<string, string | undefined>

export const SUPABASE_URL = (env.VITE_SUPABASE_URL ?? 'https://rragredaurofwsxhzpbw.supabase.co').replace(/\/+$/, '')
export const SUPABASE_KEY = env.VITE_SUPABASE_PUBLISHABLE_KEY ?? 'sb_publishable_3s2FNxmXmfbWtsVwkh1Jdw_ktlsuV9b'

export const CONFIGURED = /^https:\/\/[a-z0-9-]+\.supabase\.co$/i.test(SUPABASE_URL) && SUPABASE_KEY.length > 20

export const APP_NAME = 'Relay'
export const STORAGE_BUCKET = 'relay-files'
