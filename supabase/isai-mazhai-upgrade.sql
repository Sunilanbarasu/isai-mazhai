-- Isai Mazhai upgrade migration
-- Run this in Supabase SQL Editor.

alter table public.songs
  add column if not exists notes text,
  add column if not exists lyrics text,
  add column if not exists album text,
  add column if not exists artist text,
  add column if not exists deleted_at timestamptz,
  add column if not exists play_count integer not null default 0,
  add column if not exists last_played_at timestamptz;

alter table public.playlists
  add column if not exists description text,
  add column if not exists cover_url text;

create index if not exists songs_user_deleted_idx
  on public.songs (user_id, deleted_at);

create table if not exists public.music_diary (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  song_id uuid,
  entry text not null,
  mood text,
  created_at timestamptz not null default now()
);

alter table public.music_diary enable row level security;

drop policy if exists "Users manage their own music diary"
  on public.music_diary;

create policy "Users manage their own music diary"
  on public.music_diary
  for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create table if not exists public.listening_history (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  song_id uuid,
  played_at timestamptz not null default now(),
  listened_seconds integer not null default 0
);

alter table public.listening_history enable row level security;

drop policy if exists "Users manage their own listening history"
  on public.listening_history;

create policy "Users manage their own listening history"
  on public.listening_history
  for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create index if not exists listening_history_user_date_idx
  on public.listening_history (user_id, played_at desc);
