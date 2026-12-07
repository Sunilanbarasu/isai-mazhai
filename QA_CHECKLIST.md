# Isai Mazhai — Feature & Mobile QA Checklist

Status Legend: `[AUTOMATED]` = verified by script/unit tests/browser guest suite | `[CODE-VERIFIED]` = code paths verified during QA pass | `[MANUAL]` = requires live authenticated Google session, physical device, or third-party account

## 1. Player & Multi-Source Playback
- `[CODE-VERIFIED]` Play/Pause/Seek/Next/Prev/Volume/Mute unified coordinator across Personal, Global, Audius, Jamendo, Apple iTunes 30s previews, and Internet Archive audio decks (`src/main.jsx`).
- `[CODE-VERIFIED]` Official YouTube IFrame Player API (`playSessionIdRef` race guard, Audio/Video toggle, Playlist embed) & Official Spotify Embed (`startSpotifyPlayback`, `stopAllPlayback` stops overlapping sources so only 1 source plays at once).
- `[CODE-VERIFIED]` Isolated playback time store (`src/utils/playbackClock.js`) updates `<MiniPlayerProgress>` & open `<NowPlayingOverlay>` <= 4x/sec with **0** `App` / `<SongRow>` re-renders per tick.
- `[MANUAL]` Resume position across repeat/shuffle, crossfade deck handoff, and Android/iOS MediaSession hardware controls while screen locked.

## 2. Queue & Persistence
- `[CODE-VERIFIED]` Add to Queue, Play Next, Remove, Move Up/Down/Top, Clear, Drag-and-Drop reorder, and Undo toasts across mixed Personal/Global/YouTube/Spotify/Audius sources (`smartQueue`, persisted by user id).
- `[MANUAL]` Refresh page while signed in to verify restored `smartQueue` order and instant playback resume.

## 3. Library Views, Counts & Rows
- `[AUTOMATED]` `Most Played` & `VirtualSongList` render 36/36 rows immediately with zero hidden `.song` opacity trap and `0px` top spacer (`verify_qa_fix.mjs`).
- `[CODE-VERIFIED]` All views (`All`, `Favourites`, `Recently Played`, `Most Played`, `Recently Deleted`, Folders, Playlists) derive from `songs` consistently; sort/filter/grid/list switch cleanly; `SongRow` wrapped in `React.memo` with `content-visibility: auto`.
- `[MANUAL]` Inline metadata editing, bulk select + bulk favorite/restore/delete + Undo, and ID3 cover persistence across 222+ user tracks.

## 4. Metadata Cleaner, Covers & Brand Logo
- `[AUTOMATED]` `cleanTrackTitle`, `cleanArtistName`, `cleanAlbumName`, and `formatDisplayName` strip emojis, `#shorts`, `official`, `topic`, `VEVO`, `"x"`-collab junk, deduplicate `"A.Sunil01 A.Sunil01"`, and never render `"Unknown artist"` (`verify_qa2_perf.mjs`).
- `[AUTOMATED]` `scoreCoverMatch` similarity filter + 7-day `localStorage` no-match cache (`im-itunes-cover-cache-v1`), `<TrackArtwork>` 6 Monsoon Sunset abstract SVG motifs without letter monograms, `<BrandLogo>`, and PWA icons (`public/favicon.svg`, `apple-touch-icon.png`, `icon-192.png`, `icon-512.png`).

## 5. Online Music & Global Search
- `[AUTOMATED]` `OnlineMusic.jsx` wraps `GlobalSearch.jsx` (`modalMode`) with `<Tabs>` measuring each tab (`offsetLeft`/`offsetWidth`, `z-index` behind `#FFFFFF` active label over violet->magenta pill), borderless `:focus-within` search bar, and unobtrusive `"<Provider> – setup needed"` chips (no technical strings shown in UI).
- `[AUTOMATED]` `GlobalSearch` result rows render crisp 56px artwork (YouTube `hqdefault.jpg`), 2-line title clamp, source pill, duration, ONE round 40px Play button, and `⋯` popover menu (`Play Next`, `Add to Queue`, `Save to Cloud Library` for eligible Audius tracks only).
- `[MANUAL]` Signed-in Audius authorized download & Supabase cloud save flow; active YouTube/Spotify API key search results.

## 6. Performance Tiers, Responsiveness & Mobile Alignment
- `[AUTOMATED]` `Smooth` performance tier added as default on mobile/touch/low-spec devices (`getDefaultMotionIntensity`), zero blur/`backdrop-filter`/aurora/particles in `smooth` mode, `<180ms` route fade/slide transitions without `startViewTransition` stall, single `requestAnimationFrame` hub (`motion.js`), async chunks (`HomeDashboard`, `GlobalSearch`, `OnlineMusic`, `NowPlayingOverlay`, `WrappedStats`, `JamRooms`, `CommandPalette`, `fflate`, `qrcode.react`), and `vite:preloadError` + SW v3 recovery.
- `[AUTOMATED]` Guest Auth & Global Music overflow verified across mobile (`360px`, `390px`, `430px`) & desktop (`768px`, `1280px`, `1440px`, `1920px`).
- `[MANUAL]` Signed-in iOS Safari & Android Chrome testing for `visualViewport` keyboard hiding, 2-column library grid, 56px mobile rows, and swipe-down Now Playing on 667px phones.

## 7. Folders, Playlists, Upload/ZIP, Jam Rooms & Settings
- `[CODE-VERIFIED]` Folder/playlist hover actions overlay right side cleanly (`flex: 1; min-width: 0` on labels); Add Songs & Settings EQ modals open as bottom sheets on mobile (`max-height: 90dvh`, `Escape` + backdrop close + Tab focus trap).
- `[MANUAL]` Creating/renaming/deleting folders & playlists, uploading MP3/ZIP archives, Jam Room live presence/sync/chat/reactions, and switching themes (`monsoon`/`neon`/`emerald`/`midnight`/`light`) while signed in.

## 8. Crash Protection, iTunes Proxy, Shared Library, Bulk Selection & Count Consistency
- `[AUTOMATED]` Zero undefined identifiers (`npm run check` across `src/`), module-level `formatTime`, `<PlayerErrorBoundary>` around mini-player and `NowPlayingOverlay`, Rules-of-Hooks check, and sign-in transition Fiber mount (`verify_part1_player.mjs`, `verify_signin_transition.bundle.cjs`, `check_hooks.mjs`).
- `[AUTOMATED]` Vercel `/api/itunes` proxy (`api/itunes.js`, `vercel.json` excluding `/api/`), cleaned query builder, 7-day no-match cache, concurrency 2, and 3-failure 10-min circuit breaker (`verify_shared_bulk_counts.mjs`).
- `[AUTOMATED]` Unified library count & view selector (`src/utils/libraryCounts.js`) ensures `sidebar badge == library header == home summary == rendered rows` across `All`, `Shared Library`, `Favourites`, `Recent`, `Most Played`, `Trash`, `Folders`, and `Playlists` without deleted ghost IDs (`verify_shared_bulk_counts.mjs`).
- `[MANUAL]` Signed-in playback: click any song to start playback, pause, seek, open `NowPlayingOverlay` & queue drawer, and confirm zero `ReferenceError` / React errors.
- `[MANUAL]` Bulk selection UX: enter `Select songs`, test `Select all`, Shift+Click range selection, `Move to Folder` -> `+ New folder...`, `Delete` + `Undo` toast, batch `Share`, mobile `<= 768px` bottom sheet touch targets, and `Escape` to exit.
- `[MANUAL]` Shared Library multi-account check (after applying `supabase/migrations/20261207_shared_library.sql`):
  - Toggle `"Share my new uploads with everyone"` OFF/ON across Profile / Settings / Add Songs.
  - Share tracks from Account A (confirm audience modal shows), then sign in as Account B: confirm Account B sees & plays Account A's shared tracks in `Shared Library`, shows uploader badge, can Favourite (per-user) & Add to Playlist, and cannot edit metadata, move to folder, or delete Account A's tracks; confirm signed-out/guest view does NOT see shared library songs.
