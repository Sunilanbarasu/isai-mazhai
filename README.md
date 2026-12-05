# Isai Mazhai (இசை மழை)

React + Vite PWA music library using Supabase Auth, Postgres tables, and a private `music` Storage bucket.

## Requirements
- Node.js 20.19+ or 22.12+
- Supabase project with `folders`, `songs`, `playlists` tables and a private `music` bucket.
- Supabase Auth provider enabled.

## Configure
1. Copy `.env.example` to `.env.local`.
2. Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` (publishable key only; never put a service-role key in the browser).
3. Configure Supabase Auth Site URL and Redirect URLs for local and deployed URLs.

## Run locally (PowerShell)
```powershell
npm install
Copy-Item .env.example .env.local
notepad .env.local
npm run dev
```
Open the URL printed by Vite, normally http://localhost:5173.

## Production build
```powershell
npm run build
npm run preview
```
Vercel: Framework Preset `Vite`, Build Command `npm run build`, Output Directory `dist`. Add the two `VITE_` variables in project settings.

## Existing app functionality
- Google OAuth sign-in; email/password auth helpers are present in source.
- Individual audio upload and ZIP extraction/import.
- Cloud song list, signed-URL playback, favourites, delete, folder creation, playlist creation and search.
- PWA shell/service-worker registration.

## Staged upgrade scope

The upgrade is being developed on branch `feature/isai-mazhai-staged-upgrade`; the `main` branch is not overwritten.

### Stage 0 — data-safe foundation
- Additive SQL migration for soft-delete timestamps, song metadata, cover art, mood tags, lyrics, notes, play statistics, playlist descriptions/covers/share tokens, smart-folder metadata, private notes, listening history, settings and backup manifests.
- New tables have user-scoped Row Level Security policies.
- Existing song rows, playlist rows and Storage objects are not deleted or rewritten.

Apply the migration from Supabase Dashboard → SQL Editor using:
`supabase/migrations/202612050001_isai_mazhai_upgrade_foundation.sql`.

### Stage 1 — library and playlist workflows
Playlist rename/delete, playlist filtering and membership management, soft-delete/restore, metadata editing/extraction, notes, smart folders, duplicate review, moods/tags, sorting, multi-select, playlist QR and secure sharing.

### Stage 2 — player
Seeking and time display, volume/mute, repeat, shuffle, queue, play-next, lyrics, keyboard controls, playback speed, equalizer/bass boost, A–B repeat, sleep fade, crossfade/gapless playback and visualizer.

### Stage 3 — discovery and insights
Recently played, most played, listening diary, Smart DJ, Daily Mix, similar-song suggestions, voice search and year-end Wrapped.

### Stage 4 — uploads and offline
Per-file upload progress/retry, storage meter, offline audio cache, playlist download management and library export.

### Stage 5 — cloud and device continuity
Cross-device library/settings sync and metadata backup/restore. Audio file backup depends on available Storage capacity and user permissions.

### Stage 6 — finish and verification
Responsive UI, theme settings, profile/statistics, accessibility, browser compatibility and production build checks.

## Important implementation constraints
- Playlist deletion must never delete its songs.
- Song deletion is soft-delete first; permanent Storage removal is a separate explicit action.
- Duplicate cleanup must be review-and-confirm, never automatic destructive deletion.
- Browser offline storage is subject to device quota and browser eviction.
- Voice recognition, Web Audio processing and gapless/crossfade support vary by browser and audio format.
- Shared playlist links must use unguessable tokens and must not expose private audio Storage paths.
- Wrapped reports can only include listening data collected after tracking is enabled.
- Supabase Storage policies must restrict each authenticated user to their own UUID-prefixed objects. Keep the bucket private.
- The project must be tested with `npm run build` before deploying.

## Migration safety
The foundation migration is additive and can be applied before the UI stages. Take a Supabase backup before applying it. If a SQL statement fails, stop and share the error rather than applying partial manual changes.
