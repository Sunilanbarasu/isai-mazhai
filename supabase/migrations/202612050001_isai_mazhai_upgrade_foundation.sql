-- Isai Mazhai staged upgrade foundation
-- Additive migration only: existing songs, folders, playlists and storage objects are preserved.
begin;

alter table public.songs
  add column if not exists deleted_at timestamptz,
  add column if not exists cover_url text,
  add column if not exists mood_tags text[] not null default '{}',
  add column if not exists lyrics text,
  add column if not exists notes text,
  add column if not exists play_count bigint not null default 0,
  add column if not exists last_played_at timestamptz,
  add column if not exists metadata jsonb not null default '{}'::jsonb;

alter table public.playlists
  add column if not exists description text,
  add column if not exists cover_url text,
  add column if not exists is_public boolean not null default false,
  add column if not exists share_token text,
  add column if not exists deleted_at timestamptz;

alter table public.folders
  add column if not exists is_smart boolean not null default false,
  add column if not exists smart_filter jsonb not null default '{}'::jsonb;

create index if not exists songs_user_deleted_created_idx
  on public.songs(user_id, deleted_at, created_at desc);
create index if not exists songs_user_last_played_idx
  on public.songs(user_id, last_played_at desc);
create index if not exists songs_user_fingerprint_idx
  on public.songs(user_id, fingerprint);
create unique index if not exists playlists_share_token_unique
  on public.playlists(share_token) where share_token is not null;

create table if not exists public.song_notes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  song_id uuid not null references public.songs(id) on delete cascade,
  note text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.listening_history (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  song_id uuid references public.songs(id) on delete set null,
  played_at timestamptz not null default now(),
  listened_seconds integer not null default 0 check (listened_seconds >= 0),
  source text not null default 'player'
);

create index if not exists listening_history_user_played_idx
  on public.listening_history(user_id, played_at desc);
create index if not exists song_notes_user_song_idx
  on public.song_notes(user_id, song_id);

create table if not exists public.user_music_settings (
  user_id uuid primary key references auth.users(id) on delete cascade,
  settings jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

create table if not exists public.music_backups (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  backup_name text not null default 'Isai Mazhai backup',
  manifest jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

alter table public.song_notes enable row level security;
alter table public.listening_history enable row level security;
alter table public.user_music_settings enable row level security;
alter table public.music_backups enable row level security;

drop policy if exists "Users manage own song notes" on public.song_notes;
create policy "Users manage own song notes" on public.song_notes
  for all to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "Users manage own listening history" on public.listening_history;
create policy "Users manage own listening history" on public.listening_history
  for all to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "Users manage own music settings" on public.user_music_settings;
create policy "Users manage own music settings" on public.user_music_settings
  for all to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "Users manage own music backups" on public.music_backups;
create policy "Users manage own music backups" on public.music_backups
  for all to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);

commit;
