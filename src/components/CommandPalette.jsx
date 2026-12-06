import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight, BarChart3, Compass, FolderOpen, Heart, Home,
  ListMusic, Music2, Play, Plus, Radio, Search, SlidersHorizontal,
  Sparkles, Upload, X
} from 'lucide-react';
import { cleanTrackTitle } from '../utils/metadata.js';

export default function CommandPalette({
  open,
  onClose,
  songs = [],
  publicSongs = [],
  folders = [],
  playlists = [],
  onPlaySong,
  onOpenFolder,
  onOpenPage,
  onOpenFullSearch,
  onRunAction,
  initialQuery = ''
}) {
  const [query, setQuery] = useState(initialQuery);
  const [selectedIdx, setSelectedIdx] = useState(0);
  const inputRef = useRef(null);

  useEffect(() => {
    if (!open) return;
    setQuery(initialQuery || '');
    setSelectedIdx(0);
    const id = requestAnimationFrame(() => inputRef.current?.focus());
    return () => cancelAnimationFrame(id);
  }, [open]);

  const commands = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = [];

    const quickActions = [
      { id: 'act-home', group: 'Navigate', label: 'Go to Home', sub: 'Personalized dashboard', icon: Home, run: () => onOpenPage?.('home') },
      { id: 'act-stats', group: 'Navigate', label: 'Open Listening Stats', sub: 'Your Wrapped summary', icon: BarChart3, run: () => onOpenPage?.('stats') },
      { id: 'act-upload', group: 'Actions', label: 'Upload Audio Files', sub: 'Add songs to library', icon: Upload, run: () => onRunAction?.('upload') },
      { id: 'act-playlist', group: 'Actions', label: 'Create Playlist', sub: 'Focus new playlist input', icon: ListMusic, run: () => onRunAction?.('createPlaylist') },
      { id: 'act-folder', group: 'Actions', label: 'Create Folder', sub: 'Organize songs into a folder', icon: FolderOpen, run: () => onRunAction?.('createFolder') },
      { id: 'act-queue', group: 'Actions', label: 'Toggle Up Next Queue', sub: 'Open playback queue drawer', icon: Music2, run: () => onRunAction?.('toggleQueue') },
      { id: 'act-smartdj', group: 'Actions', label: 'Start Smart DJ', sub: 'Queue tailored recommendations', icon: Sparkles, run: () => onRunAction?.('smartDj') },
      { id: 'act-online', group: 'Actions', label: 'Open Online Music', sub: 'Search YouTube & Audius', icon: Compass, run: () => onRunAction?.('openOnline') },
      { id: 'act-jam', group: 'Actions', label: 'Open Jam Rooms', sub: 'Listen live with friends', icon: Radio, run: () => onRunAction?.('openJam') },
      { id: 'act-settings', group: 'Actions', label: 'Open Player Settings & 10-Band EQ', sub: 'Audio speed, crossfade & equalizer', icon: SlidersHorizontal, run: () => onRunAction?.('openSettings') },
      { id: 'act-motion-off', group: 'Appearance', label: 'Performance Tier: Off', sub: 'Disable ambient loops & motion effects', icon: Sparkles, run: () => onRunAction?.('motion:off') },
      { id: 'act-motion-smooth', group: 'Appearance', label: 'Performance Tier: Smooth', sub: 'Zero blur/particles, fast 150ms mobile transitions', icon: Sparkles, run: () => onRunAction?.('motion:smooth') },
      { id: 'act-motion-balanced', group: 'Appearance', label: 'Performance Tier: Balanced', sub: 'Fluid UI animations with battery safety', icon: Sparkles, run: () => onRunAction?.('motion:balanced') },
      { id: 'act-motion-extreme', group: 'Appearance', label: 'Performance Tier: Extreme', sub: 'Full magnetic hover, tilt & particle visuals', icon: Sparkles, run: () => onRunAction?.('motion:extreme') }
    ];

    folders.forEach((f) => {
      list.push({
        id: `fld-${f.id}`,
        group: 'Folders',
        label: f.name,
        sub: f.is_public ? 'Shared Folder' : 'Personal Folder',
        icon: FolderOpen,
        run: () => onOpenFolder?.(`folder:${f.id}`)
      });
    });

    playlists.forEach((p) => {
      list.push({
        id: `pl-${p.id}`,
        group: 'Playlists',
        label: p.name,
        sub: `${(p.song_ids || []).length + (p.shared_song_ids || []).length} songs`,
        icon: ListMusic,
        run: () => onOpenFolder?.(`playlist:${p.id}`)
      });
    });

    const allSongs = [
      ...songs.filter((s) => !s.deleted_at).map((s) => ({ ...s, _isGlobalSong: false })),
      ...publicSongs.map((s) => ({ ...s, _isGlobalSong: true }))
    ];

    const songMatches = q
      ? allSongs.filter((s) => {
          const hay = `${s.title || ''} ${s.artist || ''} ${s.album || ''} ${s.filename || ''}`.toLowerCase();
          return hay.includes(q);
        }).slice(0, 8)
      : allSongs.slice(0, 4);

    const songItems = songMatches.map((s) => {
      const cleaned = cleanTrackTitle(s.title || s.filename || '');
      return {
        id: `song-${s.id}`,
        group: s._isGlobalSong ? 'Global Music' : 'Library Songs',
        label: cleaned.title || s.title || s.filename,
        sub: s.artist || cleaned.artist || s.album || (s._isGlobalSong ? 'Global Music' : 'Personal Library'),
        icon: s.favorite ? Heart : Play,
        run: () => onPlaySong?.(s)
      };
    });

    const filteredActions = q
      ? [...quickActions, ...list].filter((it) => `${it.label} ${it.sub}`.toLowerCase().includes(q))
      : quickActions.slice(0, 6);

    const searchFallback = q
      ? [{
          id: 'act-full-search',
          group: 'Search',
          label: `Search YouTube & Audius for "${query.trim()}"`,
          sub: 'Open unified Global Search page',
          icon: Search,
          run: () => onOpenFullSearch?.(query.trim())
        }]
      : [];

    return [...songItems, ...filteredActions.slice(0, 8), ...searchFallback];
  }, [query, songs, publicSongs, folders, playlists, onPlaySong, onOpenFolder, onOpenPage, onOpenFullSearch, onRunAction]);

  useEffect(() => {
    setSelectedIdx(0);
  }, [query]);

  if (!open) return null;

  function execute(item) {
    if (!item) return;
    onClose?.();
    item.run?.();
  }

  function handleKeyDown(e) {
    if (e.key === 'Escape') {
      e.preventDefault();
      onClose?.();
      return;
    }
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setSelectedIdx((i) => (commands.length ? (i + 1) % commands.length : 0));
      return;
    }
    if (e.key === 'ArrowUp') {
      e.preventDefault();
      setSelectedIdx((i) => (commands.length ? (i - 1 + commands.length) % commands.length : 0));
      return;
    }
    if (e.key === 'Enter' && commands[selectedIdx]) {
      e.preventDefault();
      execute(commands[selectedIdx]);
    }
  }

  return (
    <div
      className="im-cmd-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Command Palette"
      onClick={onClose}
    >
      <div className="im-cmd-palette im-glass" onClick={(e) => e.stopPropagation()} onKeyDown={handleKeyDown}>
        <div className="im-cmd-input-wrap">
          <Search size={18} className="im-cmd-search-ico" />
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search songs, jump to folders/playlists, or run an action..."
            aria-label="Command palette search"
          />
          {query && (
            <button type="button" className="im-cmd-clear" onClick={() => setQuery('')} aria-label="Clear query">
              <X size={15} />
            </button>
          )}
          <kbd>Esc</kbd>
        </div>

        <div className="im-cmd-list" role="listbox">
          {commands.map((item, idx) => {
            const Icon = item.icon || ArrowRight;
            const active = idx === selectedIdx;
            return (
              <button
                key={item.id}
                type="button"
                role="option"
                aria-selected={active}
                className={`im-cmd-item ${active ? 'is-active' : ''}`}
                onMouseEnter={() => setSelectedIdx(idx)}
                onClick={() => execute(item)}
              >
                <span className="im-cmd-ico"><Icon size={16} /></span>
                <span className="im-cmd-main">
                  <b>{item.label}</b>
                  {item.sub && <small>{item.sub}</small>}
                </span>
                <span className="im-cmd-group">{item.group}</span>
              </button>
            );
          })}
          {!commands.length && (
            <div className="im-cmd-empty">
              <p>No matching songs, folders, or actions.</p>
            </div>
          )}
        </div>

        <div className="im-cmd-foot">
          <span><kbd>↑</kbd><kbd>↓</kbd> Navigate</span>
          <span><kbd>Enter</kbd> Select</span>
          <button
            type="button"
            className="im-link-btn"
            onClick={() => {
              const term = query.trim();
              onClose?.();
              onOpenFullSearch?.(term);
            }}
          >
            Open Full Global Search <ArrowRight size={13} />
          </button>
        </div>
      </div>
    </div>
  );
}
