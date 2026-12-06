import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronDown, ChevronUp, GripVertical, Heart, Languages, ListMusic, ListPlus,
  Mic2, Pause, Play, Plus, Repeat, Repeat1, Shuffle, SkipBack, SkipForward,
  Volume2, VolumeX, X
} from 'lucide-react';
import { TrackArtwork, formatDuration } from './UiKit.jsx';
import {
  cleanTrackTitle, hasTamilScript, parseLrcLyrics, transliterateTamilToLatin
} from './utils/metadata.js';
import RainCanvas from './components/RainCanvas.jsx';

export default function NowPlayingOverlay({
  open,
  onClose,
  current,
  source,
  sourceLabel,
  palette,
  dynamicBgEnabled,
  playing,
  currentTime,
  duration,
  bufferedPercent = 0,
  volume,
  muted,
  shuffle,
  repeatMode,
  queueCount,
  smartQueue = [],
  songs = [],
  getTrackSource,
  getSourceBadgeLabel,
  analyserNode = null,
  showLyricsByDefault,
  onTogglePlay,
  onPrev,
  onNext,
  onSeek,
  onVolumeChange,
  onToggleMute,
  onToggleShuffle,
  onCycleRepeat,
  onToggleFav,
  onAddToQueue,
  onAddToPlaylist,
  onPlayQueueItem,
  onMoveQueueItem,
  onRemoveQueueItem,
  onClearQueue,
  onShuffleQueue,
  onEditLyrics,
  onOpenYouTubeVideo
}) {
  const [lyricsOpen, setLyricsOpen] = useState(Boolean(showLyricsByDefault));
  const [transliterate, setTransliterate] = useState(false);
  const [queueDrawerOpen, setQueueDrawerOpen] = useState(false);
  const [dragIdx, setDragIdx] = useState(null);
  const [dragOverIdx, setDragOverIdx] = useState(null);
  const [seekHover, setSeekHover] = useState(null);
  const [useLiveSpectrum, setUseLiveSpectrum] = useState(false);
  const canvasRef = useRef(null);

  useEffect(() => {
    if (open) {
      setLyricsOpen(Boolean(showLyricsByDefault && current?.lyrics));
      setTransliterate(false);
    } else {
      setQueueDrawerOpen(false);
    }
  }, [open, current?.id, showLyricsByDefault]);

  useEffect(() => {
    if (!open || !playing || source === 'youtube' || !analyserNode) {
      setUseLiveSpectrum(false);
      return;
    }
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const reduceMotion = typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (reduceMotion) return;

    const bins = new Uint8Array(analyserNode.frequencyBinCount);
    let rafId = 0;
    let nonZeroFrames = 0;
    let zeroStreak = 0;

    const renderFrame = () => {
      if (document.hidden) {
        rafId = 0;
        return;
      }
      analyserNode.getByteFrequencyData(bins);
      let energy = 0;
      for (let i = 0; i < bins.length; i++) energy += bins[i];

      if (energy > 0) {
        nonZeroFrames++;
        zeroStreak = 0;
        if (nonZeroFrames === 2) setUseLiveSpectrum(true);
      } else {
        zeroStreak++;
        if (zeroStreak > 45) setUseLiveSpectrum(false);
      }

      const w = canvas.width;
      const h = canvas.height;
      ctx.clearRect(0, 0, w, h);

      const barCount = 24;
      const step = Math.max(1, Math.floor(bins.length / barCount));
      const gap = 4;
      const barWidth = Math.max(3, (w - (barCount - 1) * gap) / barCount);

      for (let i = 0; i < barCount; i++) {
        const val = bins[Math.min(bins.length - 1, i * step)] / 255;
        const barH = Math.max(4, Math.round(val * h));
        const x = i * (barWidth + gap);
        const y = h - barH;
        const grad = ctx.createLinearGradient(0, y, 0, h);
        grad.addColorStop(0, '#22D3EE');
        grad.addColorStop(1, '#6366F1');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.roundRect?.(x, y, barWidth, barH, 3);
        if (!ctx.roundRect) ctx.rect(x, y, barWidth, barH);
        ctx.fill();
      }
      rafId = requestAnimationFrame(renderFrame);
    };

    rafId = requestAnimationFrame(renderFrame);
    return () => {
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, [open, playing, source, analyserNode]);

  const cleanedMeta = useMemo(() => {
    if (!current) return { title: '', artist: '', album: '' };
    return cleanTrackTitle(current.title || current.filename, current.artist || '', current.album || '');
  }, [current?.id, current?.title, current?.filename, current?.artist, current?.album]);

  const rawLyrics = String(current?.lyrics || '').trim();
  const hasLyrics = Boolean(rawLyrics);
  const tamilAvailable = hasLyrics && hasTamilScript(rawLyrics);
  const lrc = useMemo(() => (hasLyrics ? parseLrcLyrics(rawLyrics) : { isSynced: false, lines: [] }), [hasLyrics, rawLyrics]);

  const activeLrcIdx = useMemo(() => {
    if (!lrc.isSynced || !lrc.lines.length) return -1;
    let found = -1;
    for (let i = 0; i < lrc.lines.length; i++) {
      if (currentTime >= lrc.lines[i].time) found = i;
      else break;
    }
    return found;
  }, [lrc, currentTime]);

  if (!open || !current) return null;

  const isPersonal = source === 'personal';
  const isYouTube = source === 'youtube';
  const progressPct = duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0;
  const displayLyrics = transliterate && tamilAvailable ? transliterateTamilToLatin(rawLyrics) : rawLyrics;

  const bgStyle = dynamicBgEnabled && Array.isArray(palette)
    ? {
        background: `radial-gradient(circle at 22% 18%, ${palette[0]}, transparent 60%), linear-gradient(160deg, ${palette[0]} 0%, ${palette[1]} 55%, #070A12 100%)`
      }
    : undefined;

  return (
    <div
      className="im-np-backdrop im-np-flip-enter"
      style={bgStyle}
      role="dialog"
      aria-modal="true"
      aria-label="Now Playing"
    >
      <RainCanvas active={open && playing} dropCount={28} />
      <div className="im-np-scrim" />
      <div className="im-np-shell">
        <header className="im-np-topbar">
          <button
            type="button"
            className="im-np-icon-btn"
            onClick={onClose}
            title="Minimize Now Playing (Esc)"
            aria-label="Minimize Now Playing"
          >
            <ChevronDown size={22} />
          </button>
          <div className="im-np-top-meta">
            <span className="im-np-kicker">NOW PLAYING</span>
            <span className={`im-source-pill is-${source}`}>{sourceLabel}</span>
          </div>
          <button
            type="button"
            className={`im-np-icon-btn ${queueDrawerOpen ? 'is-active' : ''}`}
            onClick={() => setQueueDrawerOpen(v => !v)}
            title="Slide-over Queue (Q)"
            aria-label="Toggle Slide-over Queue"
          >
            <ListMusic size={20} />
            {queueCount > 0 && <span className="im-np-badge">{queueCount}</span>}
          </button>
        </header>

        <div className="im-np-body">
          <div className="im-np-art-col">
            <div className={`im-np-art-frame ${playing ? 'is-playing' : ''}`}>
              <TrackArtwork track={{ ...current, title: cleanedMeta.title }} size={320} className="im-np-artwork" />
            </div>

            <div className="im-np-visualizer-wrap" title={isYouTube || !useLiveSpectrum ? 'Decorative visualizer' : 'Live audio spectrum'}>
              <canvas
                ref={canvasRef}
                width={260}
                height={34}
                className={`im-np-spectrum ${useLiveSpectrum && playing && !isYouTube ? 'is-visible' : 'is-hidden'}`}
                aria-hidden="true"
              />
              {/* Decorative CSS fallback: YouTube IFrame and CORS-opaque streams cannot expose PCM data via AnalyserNode */}
              {(!useLiveSpectrum || isYouTube || !playing) && (
                <div className={`im-np-deco-bars ${playing ? 'is-playing' : ''}`} aria-hidden="true">
                  {Array.from({ length: 16 }, (_, idx) => (
                    <span key={idx} style={{ '--idx': idx }} />
                  ))}
                </div>
              )}
            </div>

            {isYouTube && (
              <button type="button" className="im-np-yt-hint" onClick={onOpenYouTubeVideo}>
                Switch / View Official YouTube Player
              </button>
            )}
          </div>

          <div className="im-np-info-col">
            <div className="im-np-heading">
              <div className="im-np-titles">
                <h2>{cleanedMeta.title}</h2>
                <p>
                  {cleanedMeta.artist || (isYouTube ? 'YouTube' : 'Unknown artist')}
                  {cleanedMeta.album ? ` \u00b7 ${cleanedMeta.album}` : ''}
                </p>
              </div>
              {isPersonal && (
                <button
                  type="button"
                  className={`im-np-fav im-heart-btn ${current.favorite ? 'liked' : ''}`}
                  onClick={() => onToggleFav(current)}
                  title={current.favorite ? 'Remove from Favourites (L)' : 'Add to Favourites (L)'}
                  aria-label="Toggle favourite"
                >
                  <Heart size={22} fill={current.favorite ? 'currentColor' : 'none'} />
                </button>
              )}
            </div>

            <div className="im-np-seek">
              <div
                className="im-seek-track-wrap"
                onMouseMove={(e) => {
                  if (!duration) return;
                  const rect = e.currentTarget.getBoundingClientRect();
                  const ratio = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
                  setSeekHover({ pct: ratio * 100, time: ratio * duration });
                }}
                onMouseLeave={() => setSeekHover(null)}
              >
                <div className="im-seek-rail" aria-hidden="true">
                  <div className="im-seek-buffered" style={{ width: `${Math.min(100, Math.max(0, bufferedPercent))}%` }} />
                  <div className="im-seek-fill" style={{ width: `${progressPct}%` }} />
                </div>
                {seekHover && (
                  <span className="im-seek-tooltip" style={{ left: `${seekHover.pct}%` }}>
                    {formatDuration(seekHover.time)}
                  </span>
                )}
                <input
                  type="range"
                  aria-label="Seek position"
                  min="0"
                  max={duration || 0}
                  step="0.1"
                  value={Math.min(currentTime, duration || 0)}
                  onChange={e => onSeek(Number(e.target.value))}
                />
              </div>
              <div className="im-np-times">
                <span>{formatDuration(currentTime)}</span>
                <span>{formatDuration(duration)}</span>
              </div>
            </div>

            <div className="im-np-controls">
              <button
                type="button"
                className={`im-np-ctl ${shuffle ? 'is-active' : ''}`}
                onClick={onToggleShuffle}
                title="Shuffle"
                aria-label="Toggle shuffle"
              >
                <Shuffle size={19} />
              </button>
              <button
                type="button"
                className="im-np-ctl"
                onClick={onPrev}
                title="Previous (Ctrl+Left)"
                aria-label="Previous track"
              >
                <SkipBack size={24} />
              </button>
              <button
                type="button"
                className="im-np-play-btn"
                onClick={onTogglePlay}
                title={playing ? 'Pause (Space)' : 'Play (Space)'}
                aria-label={playing ? 'Pause' : 'Play'}
              >
                {playing ? <Pause size={26} /> : <Play size={26} />}
              </button>
              <button
                type="button"
                className="im-np-ctl"
                onClick={onNext}
                title="Next (Ctrl+Right)"
                aria-label="Next track"
              >
                <SkipForward size={24} />
              </button>
              <button
                type="button"
                className={`im-np-ctl ${repeatMode !== 'off' ? 'is-active' : ''}`}
                onClick={onCycleRepeat}
                title={`Repeat: ${repeatMode}`}
                aria-label={`Repeat mode: ${repeatMode}`}
              >
                {repeatMode === 'one' ? <Repeat1 size={19} /> : <Repeat size={19} />}
              </button>
            </div>

            <div className="im-np-volume-row">
              <button
                type="button"
                className="im-np-ctl"
                onClick={onToggleMute}
                title={muted ? 'Unmute (M)' : 'Mute (M)'}
                aria-label={muted ? 'Unmute' : 'Mute'}
              >
                {muted ? <VolumeX size={18} /> : <Volume2 size={18} />}
              </button>
              <input
                type="range"
                className="im-np-volume-slider"
                aria-label="Volume"
                min="0"
                max="1"
                step="0.01"
                value={muted ? 0 : volume}
                onChange={e => onVolumeChange(Number(e.target.value))}
              />
            </div>

            <div className="im-np-actions-bar">
              <button type="button" onClick={() => onAddToQueue(current)} title="Add current track to queue">
                <ListPlus size={16} /> Add to Queue
              </button>
              {isPersonal && (
                <button type="button" onClick={() => onAddToPlaylist(current)} title="Add to playlist">
                  <Plus size={16} /> Add to Playlist
                </button>
              )}
              <button
                type="button"
                className={lyricsOpen ? 'is-active' : ''}
                onClick={() => setLyricsOpen(v => !v)}
                title={hasLyrics ? 'Show/hide lyrics' : 'Lyrics'}
              >
                <Mic2 size={16} /> {lyricsOpen ? 'Hide Lyrics' : 'Lyrics'}
              </button>
              <button
                type="button"
                className={queueDrawerOpen ? 'is-active' : ''}
                onClick={() => setQueueDrawerOpen(v => !v)}
                title="Slide-over upcoming queue"
              >
                <ListMusic size={16} /> Queue {queueCount > 0 ? `(${queueCount})` : ''}
              </button>
            </div>

            {lyricsOpen && (
              <div className="im-np-lyrics-box">
                <div className="im-np-lyrics-head">
                  <b>{lrc.isSynced ? 'Synced Lyrics' : 'Lyrics'}</b>
                  <div className="im-np-lyrics-tools">
                    {tamilAvailable && (
                      <button
                        type="button"
                        className={transliterate ? 'is-active' : ''}
                        onClick={() => setTransliterate(v => !v)}
                        title="Toggle Romanized transliteration"
                      >
                        <Languages size={14} /> {transliterate ? 'Tamil Script' : 'Transliterate'}
                      </button>
                    )}
                    {isPersonal && (
                      <button type="button" onClick={() => onEditLyrics(current)}>
                        {hasLyrics ? 'Edit lyrics' : 'Add lyrics'}
                      </button>
                    )}
                  </div>
                </div>
                {hasLyrics ? (
                  lrc.isSynced ? (
                    <div className="im-np-lrc-list">
                      {lrc.lines.map((line, i) => {
                        const text = transliterate && hasTamilScript(line.text)
                          ? transliterateTamilToLatin(line.text)
                          : line.text;
                        return (
                          <button
                            key={i}
                            type="button"
                            className={`im-np-lrc-line ${i === activeLrcIdx ? 'is-active' : ''}`}
                            onClick={() => onSeek?.(line.time)}
                          >
                            {text || '\u266A'}
                          </button>
                        );
                      })}
                    </div>
                  ) : (
                    <pre className="im-np-lyrics-text">{displayLyrics}</pre>
                  )
                ) : (
                  <p className="im-np-lyrics-empty">
                    {isPersonal
                      ? 'No lyrics saved for this song yet. Click "Add lyrics" to attach them.'
                      : 'Lyrics are not available for this online track.'}
                  </p>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {queueDrawerOpen && (
        <aside className="im-np-queue-drawer im-glass" aria-label="Slide-over queue">
          <div className="im-np-drawer-head">
            <div>
              <strong>Up Next ({smartQueue.length})</strong>
              <small>Drag or use arrows to reorder</small>
            </div>
            <div className="im-np-drawer-actions">
              {smartQueue.length > 1 && <button type="button" onClick={onShuffleQueue}>Shuffle</button>}
              {smartQueue.length > 0 && <button type="button" onClick={onClearQueue}>Clear</button>}
              <button type="button" aria-label="Close queue drawer" onClick={() => setQueueDrawerOpen(false)}>
                <X size={16} />
              </button>
            </div>
          </div>

          {smartQueue.length ? (
            <ol className="im-queue-list">
              {smartQueue.map((q, i) => {
                const src = getTrackSource ? getTrackSource(q) : 'personal';
                const s = (src === 'personal' ? songs.find(x => x.id === q.id) : null) || q;
                const clean = cleanTrackTitle(s.title || s.filename, s.artist || '');
                return (
                  <li
                    key={`${q.id}-${i}`}
                    className={`im-queue-row ${dragIdx === i ? 'is-dragging' : ''} ${dragOverIdx === i && dragIdx !== i ? 'is-drag-over' : ''}`}
                    draggable
                    onDragStart={(e) => {
                      setDragIdx(i);
                      e.dataTransfer?.setData('text/plain', String(i));
                    }}
                    onDragOver={(e) => {
                      e.preventDefault();
                      if (dragIdx !== null && dragOverIdx !== i) setDragOverIdx(i);
                    }}
                    onDrop={(e) => {
                      e.preventDefault();
                      const from = dragIdx !== null ? dragIdx : Number(e.dataTransfer?.getData('text/plain'));
                      if (Number.isInteger(from) && from !== i) onMoveQueueItem?.(from, i);
                      setDragIdx(null);
                      setDragOverIdx(null);
                    }}
                    onDragEnd={() => {
                      setDragIdx(null);
                      setDragOverIdx(null);
                    }}
                  >
                    <span className="im-q-grip" aria-hidden="true"><GripVertical size={14} /></span>
                    <button
                      type="button"
                      className="im-q-title"
                      onClick={() => onPlayQueueItem?.(s, i)}
                    >
                      <span className={`im-source-pill is-${src}`}>
                        {getSourceBadgeLabel ? getSourceBadgeLabel(s) : src}
                      </span>
                      <span className="im-q-text">
                        <b>{clean.title}</b>
                        {clean.artist && <small>{clean.artist}</small>}
                      </span>
                    </button>
                    <div className="im-q-controls">
                      <button type="button" className="im-q-move" disabled={i === 0} onClick={() => onMoveQueueItem?.(i, i - 1)} aria-label="Move up"><ChevronUp size={14} /></button>
                      <button type="button" className="im-q-move" disabled={i === smartQueue.length - 1} onClick={() => onMoveQueueItem?.(i, i + 1)} aria-label="Move down"><ChevronDown size={14} /></button>
                      <button type="button" className="im-q-x" onClick={() => onRemoveQueueItem?.(i)} aria-label="Remove">&times;</button>
                    </div>
                  </li>
                );
              })}
            </ol>
          ) : (
            <p className="im-queue-empty">Queue is empty. Add songs to queue them next.</p>
          )}
        </aside>
      )}
    </div>
  );
}
