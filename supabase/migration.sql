-- Relay — shared lists for a small group.
-- Paste this whole file into Supabase → SQL Editor → Run. It is safe to run twice.
--
-- What it creates: tables, RLS (member-only access), space/invite functions,
-- a private storage bucket, realtime publication, and a daily pg_cron heartbeat.
--
-- If you would like the app to work when a free project is quiet: the heartbeat
-- below writes a row once a day. If "create extension pg_cron" is refused, open
-- Database → Extensions, enable pg_cron, then run this file again.

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------- tables

create table if not exists public.profiles (
  id           uuid primary key references auth.users (id) on delete cascade,
  display_name text not null default 'Someone',
  created_at   timestamptz not null default now()
);

create table if not exists public.spaces (
  id         uuid primary key default gen_random_uuid(),
  name       text not null,
  created_by uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);

create table if not exists public.space_members (
  space_id     uuid not null references public.spaces (id) on delete cascade,
  user_id      uuid not null references auth.users (id) on delete cascade,
  role         text not null default 'member' check (role in ('owner', 'member')),
  label        text,
  joined_at    timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  primary key (space_id, user_id)
);

create table if not exists public.invites (
  code       text primary key,
  space_id   uuid not null references public.spaces (id) on delete cascade,
  created_by uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  expires_at timestamptz,
  max_uses   int  not null default 5,
  uses       int  not null default 0
);

create table if not exists public.lists (
  id         uuid primary key default gen_random_uuid(),
  space_id   uuid not null references public.spaces (id) on delete cascade,
  name       text not null,
  kind       text not null default 'checklist',
  columns    jsonb not null default '[]'::jsonb,
  position   double precision not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create table if not exists public.items (
  id         uuid primary key default gen_random_uuid(),
  list_id    uuid not null references public.lists (id) on delete cascade,
  title      text not null default '',
  done       boolean not null default false,
  position   double precision not null default 0,
  data       jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  updated_by uuid,
  deleted_at timestamptz
);

create table if not exists public.notes (
  id         uuid primary key default gen_random_uuid(),
  space_id   uuid not null references public.spaces (id) on delete cascade,
  title      text not null default 'Untitled',
  body       text not null default '',
  position   double precision not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create table if not exists public.files (
  id         uuid primary key default gen_random_uuid(),
  space_id   uuid not null references public.spaces (id) on delete cascade,
  item_id    uuid references public.items (id) on delete cascade,
  name       text not null,
  path       text not null,
  size       bigint,
  mime       text,
  created_by uuid,
  created_at timestamptz not null default now(),
  deleted_at timestamptz
);

create table if not exists public.heartbeat (
  id bigserial primary key,
  at timestamptz not null default now()
);

create index if not exists items_list_idx    on public.items (list_id) where deleted_at is null;
create index if not exists lists_space_idx   on public.lists (space_id) where deleted_at is null;
create index if not exists notes_space_idx   on public.notes (space_id) where deleted_at is null;
create index if not exists files_space_idx   on public.files (space_id) where deleted_at is null;
create index if not exists members_user_idx  on public.space_members (user_id);
create index if not exists invites_space_idx on public.invites (space_id);

-- ------------------------------------------------------- access helpers
-- These are SECURITY DEFINER on purpose: the policies below call them against
-- tables that have RLS, and a policy that queried those tables directly would
-- recurse. They take no user input beyond an id and only ever return a boolean.

create or replace function public.is_member(p_space uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1 from public.space_members m
    where m.space_id = p_space and m.user_id = auth.uid()
  );
$$;

create or replace function public.is_owner(p_space uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1 from public.space_members m
    where m.space_id = p_space and m.user_id = auth.uid() and m.role = 'owner'
  );
$$;

create or replace function public.is_member_of_list(p_list uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1
    from public.lists l
    join public.space_members m on m.space_id = l.space_id
    where l.id = p_list and m.user_id = auth.uid()
  );
$$;

create or replace function public.shares_space_with(p_user uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1
    from public.space_members mine
    join public.space_members theirs on theirs.space_id = mine.space_id
    where mine.user_id = auth.uid() and theirs.user_id = p_user
  );
$$;

-- Storage paths start with the space id; this pulls it out and ignores rubbish.
create or replace function public.storage_space_id(p_name text)
returns uuid
language plpgsql
stable
as $$
declare
  v_first text;
begin
  v_first := (storage.foldername(p_name))[1];
  if v_first ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$' then
    return v_first::uuid;
  end if;
  return null;
exception when others then
  return null;
end;
$$;

-- ------------------------------------------------------------- functions

create or replace function public.touch_row()
returns trigger
language plpgsql
as $$
begin
  new.updated_at := now();
  if tg_table_name = 'items' then
    new.updated_by := auth.uid();
  end if;
  return new;
end;
$$;

drop trigger if exists touch_lists on public.lists;
create trigger touch_lists before update on public.lists
  for each row execute function public.touch_row();

drop trigger if exists touch_items on public.items;
create trigger touch_items before update on public.items
  for each row execute function public.touch_row();

drop trigger if exists touch_notes on public.notes;
create trigger touch_notes before update on public.notes
  for each row execute function public.touch_row();

create or replace function public.create_space(p_name text)
returns public.spaces
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_space public.spaces;
begin
  if auth.uid() is null then
    raise exception 'not signed in';
  end if;

  insert into public.spaces (name, created_by)
  values (coalesce(nullif(trim(p_name), ''), 'Shared space'), auth.uid())
  returning * into v_space;

  insert into public.space_members (space_id, user_id, role)
  values (v_space.id, auth.uid(), 'owner');

  return v_space;
end;
$$;

create or replace function public.create_invite(
  p_space    uuid,
  p_days     int default 7,
  p_max_uses int default 5
)
returns public.invites
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_code  text;
  v_invite public.invites;
begin
  if not public.is_member(p_space) then
    raise exception 'not a member of this space';
  end if;

  loop
    v_code := upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 10));
    begin
      insert into public.invites (code, space_id, created_by, expires_at, max_uses)
      values (v_code, p_space, auth.uid(), now() + make_interval(days => greatest(p_days, 1)), greatest(p_max_uses, 1))
      returning * into v_invite;
      exit;
    exception when unique_violation then
      -- vanishingly unlikely; try another code
    end;
  end loop;

  return v_invite;
end;
$$;

create or replace function public.redeem_invite(p_code text)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_invite public.invites;
begin
  if auth.uid() is null then
    raise exception 'not signed in';
  end if;

  select * into v_invite
  from public.invites
  where code = upper(trim(p_code))
  for update;

  if not found then
    raise exception 'That code was not found.';
  end if;
  if v_invite.expires_at is not null and v_invite.expires_at < now() then
    raise exception 'That code has expired.';
  end if;
  if v_invite.uses >= v_invite.max_uses then
    raise exception 'That code has already been used up.';
  end if;

  insert into public.space_members (space_id, user_id, role)
  values (v_invite.space_id, auth.uid(), 'member')
  on conflict (space_id, user_id) do nothing;

  update public.invites set uses = uses + 1 where code = v_invite.code;

  return v_invite.space_id;
end;
$$;

revoke all on function public.create_space(text) from public, anon;
revoke all on function public.create_invite(uuid, int, int) from public, anon;
revoke all on function public.redeem_invite(text) from public, anon;
grant execute on function public.create_space(text) to authenticated;
grant execute on function public.create_invite(uuid, int, int) to authenticated;
grant execute on function public.redeem_invite(text) to authenticated;

-- ------------------------------------------------------------ row rules

alter table public.profiles      enable row level security;
alter table public.spaces        enable row level security;
alter table public.space_members enable row level security;
alter table public.invites       enable row level security;
alter table public.lists         enable row level security;
alter table public.items         enable row level security;
alter table public.notes         enable row level security;
alter table public.files         enable row level security;
alter table public.heartbeat     enable row level security;

drop policy if exists "profiles: read self or shared space" on public.profiles;
create policy "profiles: read self or shared space" on public.profiles
  for select to authenticated
  using (id = (select auth.uid()) or public.shares_space_with(id));

drop policy if exists "profiles: insert self" on public.profiles;
create policy "profiles: insert self" on public.profiles
  for insert to authenticated
  with check (id = (select auth.uid()));

drop policy if exists "profiles: update self" on public.profiles;
create policy "profiles: update self" on public.profiles
  for update to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

drop policy if exists "spaces: read as member" on public.spaces;
create policy "spaces: read as member" on public.spaces
  for select to authenticated
  using (public.is_member(id));

drop policy if exists "spaces: rename as member" on public.spaces;
create policy "spaces: rename as member" on public.spaces
  for update to authenticated
  using (public.is_member(id))
  with check (public.is_member(id));

drop policy if exists "members: read own space" on public.space_members;
create policy "members: read own space" on public.space_members
  for select to authenticated
  using (user_id = (select auth.uid()) or public.is_member(space_id));

drop policy if exists "members: update self" on public.space_members;
create policy "members: update self" on public.space_members
  for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

drop policy if exists "members: leave or be removed" on public.space_members;
create policy "members: leave or be removed" on public.space_members
  for delete to authenticated
  using (user_id = (select auth.uid()) or public.is_owner(space_id));

drop policy if exists "invites: read as member" on public.invites;
create policy "invites: read as member" on public.invites
  for select to authenticated
  using (public.is_member(space_id));

drop policy if exists "invites: owner revokes" on public.invites;
create policy "invites: owner revokes" on public.invites
  for delete to authenticated
  using (public.is_owner(space_id));

drop policy if exists "lists: read as member" on public.lists;
create policy "lists: read as member" on public.lists
  for select to authenticated
  using (public.is_member(space_id));

drop policy if exists "lists: insert as member" on public.lists;
create policy "lists: insert as member" on public.lists
  for insert to authenticated
  with check (public.is_member(space_id));

drop policy if exists "lists: edit as member" on public.lists;
create policy "lists: edit as member" on public.lists
  for update to authenticated
  using (public.is_member(space_id))
  with check (public.is_member(space_id));

drop policy if exists "items: read as member" on public.items;
create policy "items: read as member" on public.items
  for select to authenticated
  using (public.is_member_of_list(list_id));

drop policy if exists "items: insert as member" on public.items;
create policy "items: insert as member" on public.items
  for insert to authenticated
  with check (public.is_member_of_list(list_id));

drop policy if exists "items: edit as member" on public.items;
create policy "items: edit as member" on public.items
  for update to authenticated
  using (public.is_member_of_list(list_id))
  with check (public.is_member_of_list(list_id));

drop policy if exists "notes: read as member" on public.notes;
create policy "notes: read as member" on public.notes
  for select to authenticated
  using (public.is_member(space_id));

drop policy if exists "notes: insert as member" on public.notes;
create policy "notes: insert as member" on public.notes
  for insert to authenticated
  with check (public.is_member(space_id));

drop policy if exists "notes: edit as member" on public.notes;
create policy "notes: edit as member" on public.notes
  for update to authenticated
  using (public.is_member(space_id))
  with check (public.is_member(space_id));

drop policy if exists "files: read as member" on public.files;
create policy "files: read as member" on public.files
  for select to authenticated
  using (public.is_member(space_id));

drop policy if exists "files: insert as member" on public.files;
create policy "files: insert as member" on public.files
  for insert to authenticated
  with check (public.is_member(space_id));

drop policy if exists "files: edit as member" on public.files;
create policy "files: edit as member" on public.files
  for update to authenticated
  using (public.is_member(space_id))
  with check (public.is_member(space_id));

-- Only the heartbeat time is public, so the keep-alive read works with the
-- publishable key. Nothing else is readable without a member session.
drop policy if exists "heartbeat: public read" on public.heartbeat;
create policy "heartbeat: public read" on public.heartbeat
  for select to anon, authenticated
  using (true);

-- ------------------------------------------------------------- grants

grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant usage, select on all sequences in schema public to authenticated;
grant select on public.heartbeat to anon;

-- ------------------------------------------------------ storage bucket

insert into storage.buckets (id, name, public)
values ('relay-files', 'relay-files', false)
on conflict (id) do nothing;

drop policy if exists "relay files: read" on storage.objects;
create policy "relay files: read" on storage.objects
  for select to authenticated
  using (bucket_id = 'relay-files' and public.is_member(public.storage_space_id(name)));

drop policy if exists "relay files: upload" on storage.objects;
create policy "relay files: upload" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'relay-files' and public.is_member(public.storage_space_id(name)));

drop policy if exists "relay files: replace" on storage.objects;
create policy "relay files: replace" on storage.objects
  for update to authenticated
  using (bucket_id = 'relay-files' and public.is_member(public.storage_space_id(name)));

drop policy if exists "relay files: remove" on storage.objects;
create policy "relay files: remove" on storage.objects
  for delete to authenticated
  using (bucket_id = 'relay-files' and public.is_member(public.storage_space_id(name)));

-- ------------------------------------------------------------ realtime

do $$
declare
  t text;
begin
  foreach t in array array['lists', 'items', 'notes', 'files', 'space_members'] loop
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t
    ) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
exception when others then
  raise notice 'realtime publication skipped: %', sqlerrm;
end;
$$;

-- -------------------------------------------------- keep-alive heartbeat
-- One real write a day is genuine database activity, which is what keeps a
-- free project from going quiet. Not an official guarantee: Supabase emails a
-- week before pausing, and restoring keeps every row.

do $$
begin
  begin
    create extension if not exists pg_cron;
  exception when others then
    raise notice 'pg_cron could not be created: %', sqlerrm;
  end;

  begin
    if exists (select 1 from cron.job where jobname = 'relay-heartbeat') then
      perform cron.unschedule('relay-heartbeat');
    end if;
    perform cron.schedule('relay-heartbeat', '17 5 * * *', 'insert into public.heartbeat (at) values (now())');
  exception when others then
    raise notice 'heartbeat not scheduled (enable pg_cron, then re-run): %', sqlerrm;
  end;
end;
$$;

insert into public.heartbeat (at) values (now());

select 'Relay schema ready' as result;
