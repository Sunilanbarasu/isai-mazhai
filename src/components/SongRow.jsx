import React, { useEffect, useRef, useState } from 'react';
import {
  Check, Heart, MoreHorizontal, Pause, Pencil, Play, RotateCcw, Trash, X
} from 'lucide-react';
import { TrackArtwork, formatDuration, formatShortDate } from '../UiKit.jsx';
import { cleanTrackTitle } from '../utils/metadata.js';
import { EqualizerBars } from './Primitives.jsx';

export function SongRow({
  song,
  index = 0,
  view = 'list',
  isActive = false,
  isPlaying = false,
  isTrash = false,
  showFolderLabel = false,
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
  const [draftTitle, setDraftTitle] = useState(song.title || cleaned.title);
  const [draftArtist, setDraftArtist] = useState(song.artist || cleaned.artist);
  const [draftAlbum, setDraftAlbum] = useState(song.album || cleaned.album);
  const [heartBurstKey, setHeartBurstKey] = useState(0);
  const [unloveKey, setUnloveKey] = useState(0);

  useEffect(() => {
    if (isEditingInline) {
      setDraftTitle(song.title || cleaned.title);
      setDraftArtist(song.artist || cleaned.artist);
      setDraftAlbum(song.album || cleaned.album);
    }
  }, [isEditingInline, song.id, song.title, song.artist, song.album]);

  const staggerIdx = Math.min(index, 11);
  const metaArtist = cleaned.artist || song.filename;

  return (
    <div
      className={`song im-stagger-item ${view === 'grid' ? 'is-grid-card' : 'is-list-row'} ${isActive ? 'active is-playing-row' : ''}`}
      style={{ '--stagger': staggerIdx }}
      onContextMenu={(e) => onOpenContextMenu?.(e, song)}
      onPointerDown={(e) => onLongPressStart?.(e, song)}
      onPointerUp={onLongPressCancel}
      onPointerLeave={onLongPressCancel}
      onPointerCancel={onLongPressCancel}
      onClickCapture={onClickCapture}
    >
      {selectionMode && !song._isPublic && (
        <input
          className="im-song-select"
          type="checkbox"
          aria-label={`Select ${cleaned.title}`}
          checked={isSelected}
          onChange={() => onToggleSelect?.(song.id)}
        />
      )}

      <button
        type="button"
        className="cover im-song-cover-btn"
        onClick={() => onPlay?.(song)}
        title={isActive && isPlaying ? 'Pause' : 'Play'}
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
            {isActive && <span className="im-playing-pill">{isPlaying ? 'Playing' : 'Paused'}</span>}
          </div>
          <small>
            {metaArtist}
            {cleaned.album ? ` \u00b7 ${cleaned.album}` : ''}
            {showFolderLabel && !song._isPublic && (
              <span className="song-folder-label">
                {' \u00b7 '}
                {folderName || 'Unfiled'}
              </span>
            )}
          </small>
          {view === 'list' && (
            <span className="im-song-meta-extra">
              {song.duration > 0 ? formatDuration(song.duration) : '--:--'}
              {song.created_at ? ` \u00b7 ${formatShortDate(song.created_at)}` : ''}
            </span>
          )}
        </div>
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
          {!song._isPublic && !isEditingInline && (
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
          {!song._isPublic && (
            <button
              type="button"
              key={`heart-${heartBurstKey}-${unloveKey}`}
              className={`iconbtn im-heart-btn ${song.favorite ? 'liked' : ''} ${heartBurstKey > 0 ? 'is-bursting' : ''} ${unloveKey > 0 && !song.favorite ? 'is-unliking' : ''}`}
              onClick={() => {
                if (!song.favorite) setHeartBurstKey((k) => k + 1);
                else setUnloveKey((k) => k + 1);
                onToggleFav?.(song);
              }}
              title={song.favorite ? 'Remove from Favourites' : 'Add to Favourites'}
              aria-label="Favourite"
            >
              <Heart size={18} fill={song.favorite ? 'currentColor' : 'none'} />
              <span className="im-heart-particles" aria-hidden="true">
                <i /><i /><i /><i />
              </span>
            </button>
          )}
          <button
            type="button"
            className="iconbtn"
            title="Song options"
            aria-label={`Options for ${cleaned.title}`}
            onClick={(e) => onOpenContextMenu?.(e, song)}
          >
            <MoreHorizontal size={18} />
          </button>
        </div>
      )}
    </div>
  );
}

export function VirtualSongList({
  items = [],
  view = 'list',
  renderItem,
  emptyContent = null
}) {
  const containerRef = useRef(null);
  const [range, setRange] = useState({ start: 0, end: 60, padTop: 0, padBottom: 0 });
  const total = items.length;
  const shouldWindow = total > 60;

  useEffect(() => {
    if (!shouldWindow) return;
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
  }, [shouldWindow, total, view]);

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
      className={`songlist ${view === 'grid' ? 'is-grid' : 'is-list'} ${shouldWindow ? 'is-virtualized' : ''}`}
      style={shouldWindow ? { paddingTop: range.padTop, paddingBottom: range.padBottom } : undefined}
    >
      {visibleSlice.map((item, offset) => renderItem(item, sliceStart + offset))}
    </div>
  );
}
