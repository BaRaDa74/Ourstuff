# Relay

Shared lists, notes and files for a small group — phone first, no passwords.

A static PWA (Vite + React + TypeScript) that talks straight to Supabase with the
publishable key. There is no server of ours: access control is row level security
in Postgres, and the write queue lives in the browser so the app keeps working
offline.

## One-time setup

1. **Create the schema.** Open your project's SQL Editor and run
   [`supabase/migration.sql`](supabase/migration.sql). It creates the tables,
   policies, functions, storage bucket, realtime publication and a daily
   `pg_cron` heartbeat. It is safe to run twice.

   If `create extension pg_cron` is refused, enable pg_cron under Database →
   Extensions and run the file again.

2. **Enable anonymous sign-ins** under Authentication → Sign In / Providers.
   That is the whole sign-up flow: each device gets its own anonymous identity,
   and joining a space only needs an invite code.

3. **Point the app at the project.** `src/config.ts` holds the project URL and
   the publishable key. Both are public values; the secret / `service_role` key
   is never used by this app. To override without editing code, set
   `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` in `.env`.

## Run

```sh
bun install
bun run dev
```

`bun run build` typechecks and produces `dist/`. `bun test` covers the ordering
and queue logic.

## How sharing works

- A **space** is the unit of sharing. Everyone in it can read and change
  everything in it.
- Joining is an **invite code** created on the People screen: ten characters,
  seven days, twenty uses. No email is sent.
- **Removing** someone deletes their membership row, which removes their access
  immediately. Their name stays on what they edited.
- Writes go through an outbox in IndexedDB and replay in order when the network
  returns. Realtime subscriptions keep other devices current while the app is
  open.
- Deletes are `deleted_at` tombstones, so a partner editing an item cannot bring
  a deleted one back. Two people editing different fields of the same item both
  keep their change.

## Keeping a free project awake

Free Supabase projects pause after a week without database activity. The
migration schedules a daily `pg_cron` insert into `heartbeat` to prevent that.
Supabase does not guarantee this, but it emails a week before pausing and keeps
all data. If a pause email ever arrives, the documented fallback is one external
daily request:

```sh
curl "https://YOUR-PROJECT.supabase.co/rest/v1/heartbeat?select=id&limit=1" \
  -H "apikey: YOUR_PUBLISHABLE_KEY"
```

## Layout

```
supabase/migration.sql   schema, policies, functions, storage, cron
src/data/                supabase client, outbox, IndexedDB cache, demo client
src/state/store.tsx      optimistic writes, flushing, realtime merging
src/screens/             spaces, lists, items, notes, files, people, settings
src/lib/                 types, ordering, formatting
worker/index.js          serves the built assets through ASSETS
```
