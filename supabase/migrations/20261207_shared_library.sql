-- ============================================================================
-- Migration: Shared Library (Authenticated Cross-User Song Access)
-- File: supabase/migrations/20261207_shared_library.sql
-- IMPORTANT: Review carefully and apply manually via Supabase SQL Editor or
-- `supabase db push`. Do NOT expose shared private-library songs to anon.
-- ============================================================================

-- 1. Add sharing metadata columns to public.songs
-- WHY: Reuses the existing `public.songs` table and `music` storage bucket
-- so users can share uploads without duplicating audio files into `public-music`.
alter table public.songs
  add column if not exists is_shared boolean not null default false,
  add column if not exists owner_display_name text;

-- Index to keep Shared Library queries fast as the catalog grows
create index if not exists songs_is_shared_active_idx
  on public.songs (created_at desc)
  where is_shared = true and deleted_at is null;

-- 2. Row Level Security policies on public.songs
-- WHY: Allow any signed-in (authenticated) listener to SELECT active shared songs
-- from any user, while keeping INSERT, UPDATE, and DELETE strictly scoped to
-- the owning user (`auth.uid() = user_id`). Anonymous (`anon`) users cannot see
-- shared library rows.
alter table public.songs enable row level security;

drop policy if exists "Users view own songs" on public.songs;
drop policy if exists "Users can view their own songs" on public.songs;
drop policy if exists "Authenticated users can view own or shared songs" on public.songs;

create policy "Authenticated users can view own or shared songs"
  on public.songs
  for select
  to authenticated
  using (
    auth.uid() = user_id
    or (is_shared = true and deleted_at is null)
  );

drop policy if exists "Users insert own songs" on public.songs;
create policy "Users insert own songs"
  on public.songs
  for insert
  to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "Users update own songs" on public.songs;
create policy "Users update own songs"
  on public.songs
  for update
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "Users delete own songs" on public.songs;
create policy "Users delete own songs"
  on public.songs
  for delete
  to authenticated
  using (auth.uid() = user_id);

-- 3. Storage bucket policy for the private `music` bucket
-- WHY: Audio playback calls `supabase.storage.from('music').createSignedUrl(...)`,
-- which checks SELECT permission on `storage.objects`. Without this policy, a second
-- user can see the song row but receives 403/Object not found when generating a URL.
-- (Note: Writes/deletes in `storage.objects` stay restricted to the object owner's prefix.)
drop policy if exists "Authenticated users can read shared songs in music bucket" on storage.objects;

create policy "Authenticated users can read shared songs in music bucket"
  on storage.objects
  for select
  to authenticated
  using (
    bucket_id = 'music'
    and (
      auth.uid()::text = (storage.foldername(name))[1]
      or exists (
        select 1
        from public.songs s
        where s.storage_path = storage.objects.name
          and s.is_shared = true
          and s.deleted_at is null
      )
    )
  );

-- 4. OPTIONAL ONE-OFF BACKFILL (Commented out — uncomment ONLY if you want to mark
-- all existing non-deleted library songs as shared with every signed-in user):
--
-- update public.songs
-- set is_shared = true
-- where deleted_at is null;

-- ============================================================================
-- ROLLBACK INSTRUCTIONS
-- Run these statements if you ever need to revert this migration:
--
-- drop policy if exists "Authenticated users can read shared songs in music bucket" on storage.objects;
-- drop policy if exists "Authenticated users can view own or shared songs" on public.songs;
-- create policy "Users view own songs" on public.songs for select to authenticated using (auth.uid() = user_id);
-- drop index if exists public.songs_is_shared_active_idx;
-- alter table public.songs drop column if exists owner_display_name;
-- alter table public.songs drop column if exists is_shared;
-- ============================================================================
