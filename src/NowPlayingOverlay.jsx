import React, { useEffect, useState } from 'react';
import {
  ChevronDown, Heart, ListMusic, ListPlus, Mic2, Pause, Play,
  Plus, Repeat, Repeat1, Shuffle, SkipBack, SkipForward, Volume2, VolumeX
} from 'lucide-react';
import { TrackArtwork, formatDuration } from './UiKit.jsx';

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
  volume,
  muted,
  shuffle,
  repeatMode,
  queueCount,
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
  onOpenQueue,
  onEditLyrics,
  onOpenYouTubeVideo
}) {
  const [lyricsOpen, setLyricsOpen] = useState(Boolean(showLyricsByDefault));

  useEffect(() => {
    if (open) {
      setLyricsOpen(Boolean(showLyricsByDefault && current?.lyrics));
    }
  }, [open, current?.id, showLyricsByDefault]);

  if (!open || !current) return null;

  const isPersonal = source === 'personal';
  const isYouTube = source === 'youtube';
  const hasLyrics = Boolean(current.lyrics && String(current.lyrics).trim());
  const bgStyle = dynamicBgEnabled && Array.isArray(palette)
    ? {
        background: `radial-gradient(circle at 22% 18%, ${palette[0]}, transparent 60%), linear-gradient(160deg, ${palette[0]} 0%, ${palette[1]} 55%, #090d16 100%)`
      }
    : undefined;

  return (
    <div
      className="im-np-backdrop"
      style={bgStyle}
      role="dialog"
      aria-modal="true"
      aria-label="Now Playing"
    >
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
            className="im-np-icon-btn"
            onClick={onOpenQueue}
            title="Open Queue (Ctrl+Q)"
            aria-label="Open Queue"
          >
            <ListMusic size={20} />
            {queueCount > 0 && <span className="im-np-badge">{queueCount}</span>}
          </button>
        </header>

        <div className="im-np-body">
          <div className="im-np-art-col">
            <div className={`im-np-art-frame ${playing ? 'is-playing' : ''}`}>
              <TrackArtwork track={current} size={320} className="im-np-artwork" />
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
                <h2>{current.title || current.filename}</h2>
                <p>
                  {current.artist || (isYouTube ? 'YouTube' : 'Unknown artist')}
                  {current.album ? ` \u00b7 ${current.album}` : ''}
                </p>
              </div>
              {isPersonal && (
                <button
                  type="button"
                  className={`im-np-fav ${current.favorite ? 'liked' : ''}`}
                  onClick={() => onToggleFav(current)}
                  title={current.favorite ? 'Remove from Favourites' : 'Add to Favourites'}
                  aria-label="Toggle favourite"
                >
                  <Heart size={22} fill={current.favorite ? 'currentColor' : 'none'} />
                </button>
              )}
            </div>

            <div className="im-np-seek">
              <input
                type="range"
                aria-label="Seek position"
                min="0"
                max={duration || 0}
                step="0.1"
                value={Math.min(currentTime, duration || 0)}
                onChange={e => onSeek(Number(e.target.value))}
              />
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
                <Mic2 size={16} /> {hasLyrics ? (lyricsOpen ? 'Hide Lyrics' : 'Lyrics') : 'Lyrics'}
              </button>
              <button type="button" onClick={onOpenQueue} title="View upcoming queue">
                <ListMusic size={16} /> Queue {queueCount > 0 ? `(${queueCount})` : ''}
              </button>
            </div>

            {lyricsOpen && (
              <div className="im-np-lyrics-box">
                <div className="im-np-lyrics-head">
                  <b>Lyrics</b>
                  {isPersonal && (
                    <button type="button" onClick={() => onEditLyrics(current)}>
                      {hasLyrics ? 'Edit lyrics' : 'Add lyrics'}
                    </button>
                  )}
                </div>
                {hasLyrics ? (
                  <pre className="im-np-lyrics-text">{current.lyrics}</pre>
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
    </div>
  );
}
