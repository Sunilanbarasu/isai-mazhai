import React, { memo, useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  Check, Heart, MoreHorizontal, Pause, Pencil, Play, RotateCcw, Trash, X
} from 'lucide-react';
import { TrackArtwork, formatDuration, formatShortDate } from '../UiKit.jsx';
import { cleanTrackTitle } from '../utils/metadata.js';
import { useMotion } from '../utils/motion.js';
import { EqualizerBars } from './Primitives.jsx';

const useIsomorphicLayoutEffect =
  typeof window !== 'undefined' && typeof document?.createElement === 'function'
    ? useLayoutEffect
    : useEffect;

export const SongRow = memo(function SongRow({
  song,
  index = 0,
  view = 'list',
  isActive = false,
  isPlaying = false,
  isTrash = false,
  showFolderLabel = false,
  showOwnerBadge = false,
  isFavourited = null,
  folderName = '',
  selectionMode = false,
  isSelected = false,
  isEditingInline = false,
  onToggleSelect,
  onPlay,
  onToggleFav,
  onRestore,
  onPermanentDelete,
  onOpenContextMenu,
  onStartInlineEdit,
  onSaveInlineEdit,
  onCancelInlineEdit,
  onLongPressStart,
  onLongPressCancel,
  onClickCapture
}) {
  const cleaned = cleanTrackTitle(song.title || song.filename, song.artist || '', song.album || '');
  const isOwned = !song._isPublic && song._isOwner !== false;
  const favActive = isFavourited !== null ? Boolean(isFavourited) : Boolean(song.favorite);
  const [draftTitle, setDraftTitle] = useState(song.title || cleaned.title);
  const [draftArtist, setDraftArtist] = useState(song.artist || cleaned.artist);
  const [draftAlbum, setDraftAlbum] = useState(song.album || cleaned.album);
  const [heartBurstKey, setHeartBurstKey] = useState(0);
  const [unloveKey, setUnloveKey] = useState(0);
  const [durTimedOut, setDurTimedOut] = useState(false);

  useEffect(() => {
    if (song.duration > 0) {
      setDurTimedOut(false);
      return;
    }
    setDurTimedOut(false);
    const t = setTimeout(() => setDurTimedOut(true), 3000);
    return () => clearTimeout(t);
  }, [song.id, song.duration]);

  useEffect(() => {
    if (isEditingInline) {
      setDraftTitle(song.title || cleaned.title);
      setDraftArtist(song.artist || cleaned.artist);
      setDraftAlbum(song.album || cleaned.album);
    }
  }, [isEditingInline, song.id, song.title, song.artist, song.album]);

  const metaArtist = cleaned.artist;

  return (
    <div
      data-song-id={song.id}
      className={`song ${view === 'grid' ? 'is-grid-card' : 'is-list-row'} ${isActive ? 'active is-playing-row' : ''} ${isActive && isPlaying ? 'is-actively-playing' : ''} ${selectionMode && isSelected ? 'is-selected-row' : ''}`}
      onContextMenu={(e) => onOpenContextMenu?.(e, song)}
      onPointerDown={(e) => onLongPressStart?.(e, song)}
      onPointerUp={onLongPressCancel}
      onPointerLeave={onLongPressCancel}
      onPointerCancel={onLongPressCancel}
      onClickCapture={onClickCapture}
      onClick={(e) => {
        if (!selectionMode || isEditingInline) return;
        if (e.target.closest('button:not(.im-song-cover-btn), input, form, a, select')) return;
        onToggleSelect?.(song.id, index, e.nativeEvent);
      }}
    >
      {selectionMode && (
        <input
          className="im-song-select"
          type="checkbox"
          aria-label={`Select ${cleaned.title}`}
          checked={isSelected}
          onClick={(e) => e.stopPropagation()}
          onChange={(e) => onToggleSelect?.(song.id, index, e.nativeEvent)}
        />
      )}

      <button
        type="button"
        className="cover im-song-cover-btn"
        onClick={(e) => {
          if (selectionMode) {
            e.stopPropagation();
            onToggleSelect?.(song.id, index, e.nativeEvent);
            return;
          }
          onPlay?.(song);
        }}
        title={selectionMode ? (isSelected ? 'Deselect song' : 'Select song') : (isActive && isPlaying ? 'Pause' : 'Play')}
      >
        <TrackArtwork track={song} size={view === 'grid' ? 156 : 46} className="im-lib-art" />
        <span className={`im-cover-play ${isActive && isPlaying ? 'is-visible' : ''}`}>
          {isActive && isPlaying ? <EqualizerBars playing /> : (isActive ? <Pause size={18} /> : <Play size={18} />)}
        </span>
      </button>

      {isEditingInline ? (
        <form
          className="im-inline-edit-form"
          onSubmit={(e) => {
            e.preventDefault();
            onSaveInlineEdit?.(song, {
              title: draftTitle.trim() || cleaned.title,
              artist: draftArtist.trim(),
              album: draftAlbum.trim()
            });
          }}
        >
          <input
            aria-label="Song title"
            value={draftTitle}
            onChange={(e) => setDraftTitle(e.target.value)}
            placeholder="Title"
            autoFocus
          />
          <input
            aria-label="Artist"
            value={draftArtist}
            onChange={(e) => setDraftArtist(e.target.value)}
            placeholder="Artist"
          />
          <input
            aria-label="Album or Movie"
            value={draftAlbum}
            onChange={(e) => setDraftAlbum(e.target.value)}
            placeholder="Album / Movie"
          />
          <div className="im-inline-edit-actions">
            <button type="submit" className="primary" title="Save metadata" aria-label="Save metadata">
              <Check size={14} /> Save
            </button>
            <button type="button" onClick={onCancelInlineEdit} title="Cancel editing" aria-label="Cancel editing">
              <X size={14} />
            </button>
          </div>
        </form>
      ) : (
        <div className="songinfo">
          <div className="im-song-title-line">
            <b title={song.title || song.filename}>{cleaned.title}</b>
            {(showOwnerBadge || !isOwned) && (() => {
              const rawOwner = String(song.owner_display_name || '').trim();
              const safeOwner = rawOwner.includes('@') ? rawOwner.split('@')[0] : rawOwner;
              const ownerLabel = safeOwner || (isOwned ? 'Shared by you' : 'Community');
              return (
                <span className="im-owner-pill" title={ownerLabel}>
                  {ownerLabel}
                </span>
              );
            })()}
            {isOwned && song.is_shared && !showOwnerBadge && (
              <span className="im-owner-pill is-shared-tag" title="Visible to signed-in users">Shared</span>
            )}
            {isActive && <span className="im-playing-pill">{isPlaying ? 'Playing' : 'Paused'}</span>}
          </div>
          {(metaArtist || cleaned.album || (showFolderLabel && isOwned) || (view === 'list' && song.created_at)) && (
            <small>
              {metaArtist}
              {cleaned.album ? `${metaArtist ? ' \u00b7 ' : ''}${cleaned.album}` : ''}
              {showFolderLabel && isOwned ? `${(metaArtist || cleaned.album) ? ' \u00b7 ' : ''}${folderName || 'Unfiled'}` : ''}
              {view === 'list' && song.created_at ? `${(metaArtist || cleaned.album || (showFolderLabel && isOwned)) ? ' \u00b7 ' : ''}${formatShortDate(song.created_at)}` : ''}
            </small>
          )}
        </div>
      )}

      {view === 'list' && !isEditingInline && (
        <span className="im-song-duration">
          {song.duration > 0 ? formatDuration(song.duration) : (durTimedOut ? '\u2014' : <span className="im-dur-skel" aria-label="Loading duration" />)}
        </span>
      )}

      {isTrash ? (
        <div className="im-song-row-btns">
          <button type="button" className="iconbtn" title="Restore song" onClick={() => onRestore?.(song)}>
            <RotateCcw size={17} />
          </button>
          <button type="button" className="iconbtn" title="Permanently delete record" onClick={() => onPermanentDelete?.(song)}>
            <Trash size={17} />
          </button>
        </div>
      ) : (
        <div className="im-song-row-btns">
          {isOwned && !isEditingInline && (
            <button
              type="button"
              className="iconbtn im-row-hover-btn"
              title="Edit title, artist & album inline"
              aria-label={`Inline edit ${cleaned.title}`}
              onClick={() => onStartInlineEdit?.(song.id)}
            >
              <Pencil size={15} />
            </button>
          )}
          <button
            type="button"
            key={`heart-${heartBurstKey}-${unloveKey}`}
            className={`iconbtn im-heart-btn ${favActive ? 'liked' : ''} ${heartBurstKey > 0 ? 'is-bursting' : ''} ${unloveKey > 0 && !favActive ? 'is-unliking' : ''}`}
            onClick={() => {
              if (!favActive) setHeartBurstKey((k) => k + 1);
              else setUnloveKey((k) => k + 1);
              onToggleFav?.(song);
            }}
            title={favActive ? 'Remove from Favourites' : 'Add to Favourites'}
            aria-label="Favourite"
          >
            <Heart size={18} fill={favActive ? 'currentColor' : 'none'} />
            <span className="im-heart-particles" aria-hidden="true">
              <i /><i /><i /><i />
            </span>
          </button>
          <button
            type="button"
            className="iconbtn"
            title="Song options"
            aria-label={`Options for ${cleaned.title}`}
            onClick={(e) => {
              e.stopPropagation();
              onOpenContextMenu?.(e, song);
            }}
          >
            <MoreHorizontal size={18} />
          </button>
        </div>
      )}
    </div>
  );
});

export function VirtualSongList({
  items = [],
  view = 'list',
  listKey = '',
  renderItem,
  emptyContent = null
}) {
  const containerRef = useRef(null);
  const motion = useMotion();
  const prevRectsRef = useRef(new Map());
  const seenIdsRef = useRef(new Set());
  const prevOrderSigRef = useRef('');
  const [waveEpoch, setWaveEpoch] = useState(0);
  const [range, setRange] = useState({ start: 0, end: 60, padTop: 0, padBottom: 0 });
  const total = items.length;
  const shouldWindow = total > 60;

  // Re-trigger staggered wave ONLY on sort/filter/folder change (not play ticks)
  useEffect(() => {
    setRange({ start: 0, end: 60, padTop: 0, padBottom: 0 });
    setWaveEpoch((e) => e + 1);
  }, [listKey]);

  // Measure positions cleanly prior to FLIP
  const orderSig = `${view}|${listKey}|${items.slice(0, 40).map((i) => i.id).join(',')}`;
  useIsomorphicLayoutEffect(() => {
    const container = containerRef.current;
    if (!container || motion.isOff || prevOrderSigRef.current === orderSig) {
      prevOrderSigRef.current = orderSig;
      if (container) {
        const nextMap = new Map();
        container.querySelectorAll('.song[data-song-id]').forEach((el) => {
          nextMap.set(el.getAttribute('data-song-id'), el.getBoundingClientRect());
        });
        prevRectsRef.current = nextMap;
      }
      return;
    }

    const oldRects = prevRectsRef.current;
    const oldIds = seenIdsRef.current;
    const nodes = Array.from(container.querySelectorAll('.song[data-song-id]'));
    const nextRects = new Map();
    const nextIds = new Set();
    const toAnimate = [];

    for (const el of nodes) {
      const id = el.getAttribute('data-song-id');
      const nr = el.getBoundingClientRect();
      nextRects.set(id, nr);
      nextIds.add(id);
      const pr = oldRects.get(id);
      if (pr) {
        const dx = pr.left - nr.left;
        const dy = pr.top - nr.top;
        if (Math.abs(dx) > 1 || Math.abs(dy) > 1) {
          toAnimate.push({ el, dx, dy });
        }
      } else if (oldIds.size > 0) {
        el.classList.add('is-flip-added');
      }
    }

    if (toAnimate.length) {
      toAnimate.forEach(({ el, dx, dy }) => {
        el.style.transition = 'none';
        el.style.transform = `translate3d(${Math.round(dx)}px, ${Math.round(dy)}px, 0)`;
        el.style.willChange = 'transform';
      });
      void container.offsetHeight;
      toAnimate.forEach(({ el }) => {
        el.style.transition = 'transform 320ms var(--ease-out-expo)';
        el.style.transform = 'translate3d(0, 0, 0)';
      });
      const cleanupId = setTimeout(() => {
        toAnimate.forEach(({ el }) => {
          el.style.transition = '';
          el.style.transform = '';
          el.style.willChange = '';
        });
      }, 350);
      prevRectsRef.current = nextRects;
      seenIdsRef.current = nextIds;
      prevOrderSigRef.current = orderSig;
      return () => clearTimeout(cleanupId);
    }

    prevRectsRef.current = nextRects;
    seenIdsRef.current = nextIds;
    prevOrderSigRef.current = orderSig;
  }, [orderSig, motion.isOff]);

  // Single IntersectionObserver scroll-reveal (re-runs after wave remounts!)
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const nodes = container.querySelectorAll('.song[data-song-id]');
    if (!nodes.length) return;
    if (motion.isOff || typeof IntersectionObserver !== 'function') {
      nodes.forEach((n) => n.classList.add('is-row-visible'));
      return;
    }
    const io = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (entry.isIntersecting) {
          entry.target.classList.add('is-row-visible');
          io.unobserve(entry.target);
        }
      }
    }, { rootMargin: '60px 0px', threshold: 0.01 });
    nodes.forEach((n) => {
      const r = n.getBoundingClientRect();
      if (r.top < (window.innerHeight || 800) + 80) n.classList.add('is-row-visible');
      else io.observe(n);
    });
    return () => io.disconnect();
  }, [orderSig, waveEpoch, range.start, range.end, motion.isOff]);

  useEffect(() => {
    if (!shouldWindow) {
      setRange({ start: 0, end: total, padTop: 0, padBottom: 0 });
      return;
    }
    let rafId = 0;

    const measureAndUpdate = () => {
      rafId = 0;
      const el = containerRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const width = rect.width || window.innerWidth;
      const cols = view === 'grid' ? Math.max(1, Math.floor((width + 14) / 188)) : 1;
      const rowHeight = view === 'grid' ? 276 : 74;
      const totalRows = Math.ceil(total / cols);
      const viewportHeight = window.innerHeight || 800;

      const visibleTop = Math.max(0, -rect.top);
      const visibleBottom = Math.max(0, viewportHeight - rect.top);
      const overscanRows = view === 'grid' ? 2 : 6;
      const startRow = Math.max(0, Math.floor(visibleTop / rowHeight) - overscanRows);
      const endRow = Math.min(totalRows, Math.ceil(visibleBottom / rowHeight) + overscanRows);

      const start = startRow * cols;
      const end = Math.min(total, endRow * cols);
      const padTop = startRow * rowHeight;
      const padBottom = Math.max(0, (totalRows - endRow) * rowHeight);

      setRange((prev) =>
        prev.start === start && prev.end === end && prev.padTop === padTop && prev.padBottom === padBottom
          ? prev
          : { start, end, padTop, padBottom }
      );
    };

    const schedule = () => {
      if (!rafId) rafId = requestAnimationFrame(measureAndUpdate);
    };

    measureAndUpdate();
    window.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', schedule, { passive: true });
    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      window.removeEventListener('scroll', schedule);
      window.removeEventListener('resize', schedule);
    };
  }, [shouldWindow, total, view, listKey]);

  if (!total) {
    return (
      <div className={`songlist ${view === 'grid' ? 'is-grid' : 'is-list'}`}>
        {emptyContent}
      </div>
    );
  }

  const sliceStart = shouldWindow ? range.start : 0;
  const sliceEnd = shouldWindow ? range.end : total;
  const visibleSlice = items.slice(sliceStart, sliceEnd);

  return (
    <div
      ref={containerRef}
      key={`wave-${waveEpoch}`}
      className={`songlist ${view === 'grid' ? 'is-grid' : 'is-list'} ${shouldWindow ? 'is-virtualized' : ''}`}
      style={shouldWindow ? { paddingTop: range.padTop, paddingBottom: range.padBottom } : undefined}
    >
      {visibleSlice.map((item, offset) => renderItem(item, sliceStart + offset))}
    </div>
  );
}
