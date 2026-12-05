begin;

-- Isai Mazhai library upgrade: additive changes only.
alter table public.songs
  add column if not exists deleted_at timestamptz,
  add column if not exists notes text,
  add column if not exists lyrics text,
  add column if not exists mood_tags text[] not null default '{}',
  add column if not exists play_count integer not null default 0,
  add column if not exists last_played_at timestamptz,
  add column if not exists cover_url text,
  add column if not exists metadata jsonb not null default '{}'::jsonb;

alter table public.playlists
  add column if not exists description text,
  add column if not exists cover_url text,
  add column if not exists deleted_at timestamptz;

create index if not exists songs_user_deleted_created_idx
  on public.songs (user_id, deleted_at, created_at desc);
create index if not exists songs_user_last_played_idx
  on public.songs (user_id, last_played_at desc);
create index if not exists playlists_user_deleted_created_idx
  on public.playlists (user_id, deleted_at, created_at desc);

commit;
