-- Isai Mazhai additive foundation migration
-- Safe to apply to an existing installation: no tables or audio objects are dropped.
-- Run in Supabase SQL Editor after taking a database backup.

alter table public.songs
  add column if not exists deleted_at timestamptz,
  add column if not exists cover_url text,
  add column if not exists mood text,
  add column if not exists tags text[] not null default '{}',
  add column if not exists notes text,
  add column if not exists play_count bigint not null default 0,
  add column if not exists last_played_at timestamptz,
  add column if not exists duration_seconds numeric;

alter table public.playlists
  add column if not exists description text,
  add column if not exists cover_url text,
  add column if not exists share_token text,
  add column if not exists is_smart boolean not null default false,
  add column if not exists smart_rule jsonb not null default '{}'::jsonb;

alter table public.folders
  add column if not exists is_smart boolean not null default false,
  add column if not exists smart_rule jsonb not null default '{}'::jsonb;

create index if not exists songs_user_deleted_idx
  on public.songs(user_id, deleted_at);
create index if not exists songs_user_last_played_idx
  on public.songs(user_id, last_played_at desc);
create index if not exists songs_user_play_count_idx
  on public.songs(user_id, play_count desc);

create table if not exists public.song_notes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  song_id uuid not null,
  note text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.listening_history (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  song_id uuid not null,
  played_at timestamptz not null default now(),
  listened_seconds integer not null default 0,
  source text not null default 'library'
);

create table if not exists public.music_diary (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  entry_date date not null default current_date,
  title text,
  body text not null default '',
  song_ids uuid[] not null default '{}',
  mood text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.user_music_settings (
  user_id uuid primary key references auth.users(id) on delete cascade,
  settings jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

create table if not exists public.playlist_share_links (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  playlist_id uuid not null,
  token text not null unique,
  permission text not null default 'view' check (permission in ('view')),
  expires_at timestamptz,
  revoked_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists public.device_sync_state (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  device_id text not null,
  device_name text,
  last_seen_at timestamptz not null default now(),
  state jsonb not null default '{}'::jsonb,
  unique(user_id, device_id)
);

alter table public.song_notes enable row level security;
alter table public.listening_history enable row level security;
alter table public.music_diary enable row level security;
alter table public.user_music_settings enable row level security;
alter table public.playlist_share_links enable row level security;
alter table public.device_sync_state enable row level security;

drop policy if exists "Users manage their song notes" on public.song_notes;
create policy "Users manage their song notes" on public.song_notes
  for all to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "Users manage their listening history" on public.listening_history;
create policy "Users manage their listening history" on public.listening_history
  for all to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "Users manage their music diary" on public.music_diary;
create policy "Users manage their music diary" on public.music_diary
  for all to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "Users manage their music settings" on public.user_music_settings;
create policy "Users manage their music settings" on public.user_music_settings
  for all to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "Users manage their playlist share links" on public.playlist_share_links;
create policy "Users manage their playlist share links" on public.playlist_share_links
  for all to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "Users manage their device sync state" on public.device_sync_state;
create policy "Users manage their device sync state" on public.device_sync_state
  for all to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);
