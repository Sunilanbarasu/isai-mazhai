# Changelog

## Midnight Rain — Violet Aurora & Multi-Source Discovery (2026-12-06)

- Refined `src/design-tokens.css`, `src/UiKit.jsx`, `public/manifest.webmanifest`, and `src/style.css` to the **Violet Aurora** palette (`#070A12` / `#0D1322` / `#131B2F` / `#1A2440` surfaces, `#6366F1` -> `#8B5CF6` -> `#22D3EE` gradient accents, `html { scroll-behavior: smooth }`, CSS play/pause morphing, modal spring entrance, reduced-motion overrides, and `visibilitychange` background animation pause).
- Added Hero Spotlight card, Featured Albums carousel (`playAlbumTracks` queueing remaining album tracks cleanly), and **Trending Tamil Songs & Indian Languages** / **Mood-Based Playlists & International Hits** discovery sections to `src/HomeDashboard.jsx` (derived strictly from real library/global metadata).
- Added a **Listening Trends (By Day of Week)** chart to `src/components/WrappedStats.jsx` derived from actual playback history.
- Connected `beforeinstallprompt` / `appinstalled` PWA install prompt triggers cleanly in `src/main.jsx` (Avatar Menu and Backup & Account).

## Midnight Rain UI/UX Upgrade & Polish (2026-12-06)

### Design System & Shell
- Added `src/design-tokens.css` implementing the **Midnight Rain** palette (`#070A12` / `#0D1322` / `#131B2F` surfaces, `#6366F1` -> `#22D3EE` gradient accents, semantic colors, glassmorphism with solid fallbacks, `Noto Sans Tamil` fallback typography, and WCAG AA focus rings).
- Unified sidebar navigation styling across all routes (`Home`, `Search`, `All songs`, `Global Music`, `Online Music`, `Jam Rooms`, `Favourites`, `Recently played`, `Most played`, `Listening Stats`) with collapsible Folders/Playlists and full-name tooltips.
- Replaced header raw email and floating Settings button with an **Avatar Menu** and **Command Palette (`Ctrl+K` / `/`)**.
- Extracted reusable UI primitives (`src/components/Primitives.jsx`, `src/components/SongRow.jsx`, `src/components/CommandPalette.jsx`, `src/components/RainCanvas.jsx`, `src/components/WrappedStats.jsx`).

### Library, Metadata & Cover Art
- Added `src/utils/metadata.js` for display title cleanup (`cleanTrackTitle`), client-side ID3v2 tag & embedded album art extraction cached locally (`extractId3FromFile`, `cacheLocalTrackArtwork`), and unique deterministic gradient monogram artwork tokens (`TrackArtwork`).
- Added inline Title/Artist/Album metadata editing on personal library rows/cards.
- Upgraded multi-select mode with a floating bulk-action bar (`Favourite`, `Move to Folder`, `Add to Playlist`, `Delete` with Undo toast).
- Added lightweight window virtualization (`VirtualSongList`) for smooth 60fps scrolling on libraries with 222+ songs.

### Player, Equalizer, Online Music, Jam Rooms & Uploads
- Upgraded Web Audio pipeline to a **10-band graphic Equalizer** with curated presets plus a safe `AnalyserNode` spectrum visualizer in `NowPlayingOverlay.jsx` (and CSS decorative fallback for YouTube/CORS-opaque streams).
- Extended `NowPlayingOverlay.jsx` with seek hover preview, buffered progress rail, slide-over drag-and-drop queue drawer, LRC synced lyrics highlight, and deterministic Tamil-to-Romanized transliteration toggle.
- Added Media Session API lock-screen controls and extended keyboard shortcuts (`L`, `Q`, `/`, `ArrowUp`/`ArrowDown`).
- Redesigned `OnlineMusic.jsx` into responsive grid cards with 2-line title clamps, single Play FAB, compact `...` menu, sliding-pill segmented tabs, skeleton cards, and graceful fallback banner + Retry if YouTube playlist search fails (`supabase/functions/youtube-search/index.ts` updated and ready for deploy).
- Enhanced `JamRooms.jsx` with pulsing presence rings, live Realtime emoji reaction bursts, and an in-memory Realtime chat drawer (zero schema changes).
- Added global file drag-and-drop upload overlay, per-file SVG progress rings, and non-blocking duplicate Keep/Skip modal.
- Added a **Wrapped-style Listening Stats** page driven strictly by real playback history and updated `public/sw.js` with artwork caching and offline app-shell support.
