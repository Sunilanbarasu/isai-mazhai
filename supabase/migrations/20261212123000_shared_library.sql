-- ============================================================================
-- Isai Mazhai — Shared Library & Reference-Copy Security Migration
-- File: supabase/migrations/20261212123000_shared_library.sql
--
-- Purpose:
--   1. Ensure `public.songs` has `is_shared` (default false = private) and
--      `owner_display_name` (non-email display label).
--   2. Enable strict Row Level Security (RLS) on `public.songs`:
--        - Signed-in users can read their own songs + active shared songs.
--        - Only the owner (`auth.uid() = user_id`) can update (`is_shared`,
--          metadata, soft-delete) or delete their rows.
--        - Inserts must belong to `auth.uid()` and can reference an existing
--          shared `storage_path` ("Copy to my library") without duplicating
--          files in cloud storage.
--   3. Keep the `music` storage bucket PRIVATE and allow signed URLs for:
--        - objects inside the user's own prefix (`<uid>/...`), OR
--        - objects backing an active shared song (`is_shared = true`), OR
--        - objects backing one of the user's own library rows ("Copy to my
--          library" reference rows).
--
-- How to apply:
--   Open Supabase Dashboard -> SQL Editor -> New Query, paste this file, Run.
-- ============================================================================

alter table public.songs
  add column if not exists is_shared boolean not null default false;

alter table public.songs
  add column if not exists owner_display_name text;

create index if not exists songs_is_shared_idx
  on public.songs (is_shared)
  where is_shared = true and deleted_at is null;

alter table public.songs enable row level security;

-- Drop older/conflicting song policies if present so this migration is idempotent.
drop policy if exists "songs_select_own" on public.songs;
drop policy if exists "songs_select_own_or_shared" on public.songs;
drop policy if exists "songs_insert_own" on public.songs;
drop policy if exists "songs_insert_own_or_shared_ref" on public.songs;
drop policy if exists "songs_update_own" on public.songs;
drop policy if exists "songs_delete_own" on public.songs;

-- 1) Read: owner reads all of their rows; any signed-in user reads non-deleted shared rows.
create policy "songs_select_own_or_shared"
  on public.songs
  for select
  to authenticated
  using (
    auth.uid() = user_id
    or (is_shared = true and deleted_at is null)
  );

-- 2) Insert: owner can upload/insert their own storage paths, or create a private
--    reference copy pointing to an existing active shared track's storage_path.
create policy "songs_insert_own_or_shared_ref"
  on public.songs
  for insert
  to authenticated
  with check (
    auth.uid() = user_id
    and (
      storage_path is null
      or storage_path = ''
      or storage_path ~* '^https?://'
      or storage_path like (auth.uid()::text || '/%')
      or exists (
        select 1
        from public.songs src
        where src.storage_path = songs.storage_path
          and src.is_shared = true
          and src.deleted_at is null
      )
    )
  );

-- 3) Update: strictly owner-only (including toggling `is_shared`).
create policy "songs_update_own"
  on public.songs
  for update
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- 4) Delete: strictly owner-only.
create policy "songs_delete_own"
  on public.songs
  for delete
  to authenticated
  using (auth.uid() = user_id);

-- 5) Storage (`music` bucket stays PRIVATE; signed URLs use authenticated SELECT).
update storage.buckets
  set public = false
  where id = 'music';

drop policy if exists "music_read_own_or_shared" on storage.objects;
drop policy if exists "music_insert_own" on storage.objects;
drop policy if exists "music_delete_own" on storage.objects;

create policy "music_read_own_or_shared"
  on storage.objects
  for select
  to authenticated
  using (
    bucket_id = 'music'
    and (
      (storage.foldername(name))[1] = auth.uid()::text
      or exists (
        select 1
        from public.songs s
        where s.storage_path = storage.objects.name
          and s.deleted_at is null
          and (s.is_shared = true or s.user_id = auth.uid())
      )
    )
  );

create policy "music_insert_own"
  on storage.objects
  for insert
  to authenticated
  with check (
    bucket_id = 'music'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

-- Only allow removing an object from storage when the caller owns its prefix
-- AND no remaining `public.songs` row in any library references that object.
create policy "music_delete_own"
  on storage.objects
  for delete
  to authenticated
  using (
    bucket_id = 'music'
    and (storage.foldername(name))[1] = auth.uid()::text
    and not exists (
      select 1
      from public.songs s
      where s.storage_path = storage.objects.name
    )
  );

-- Optional backfill for legacy shared folders (uncomment only if desired):
-- update public.songs s
-- set is_shared = true
-- from public.folders f
-- where s.folder_id = f.id
--   and f.is_public = true
--   and s.deleted_at is null;

-- ============================================================================
-- Rollback instructions (run manually only if reverting this migration):
--   drop policy if exists "songs_select_own_or_shared" on public.songs;
--   drop policy if exists "songs_insert_own_or_shared_ref" on public.songs;
--   drop policy if exists "music_read_own_or_shared" on storage.objects;
--   drop policy if exists "music_delete_own" on storage.objects;
--   drop index if exists songs_is_shared_idx;
-- ============================================================================
