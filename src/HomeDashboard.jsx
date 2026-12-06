import React, { useEffect, useMemo, useState } from 'react';
import {
  Clock, Compass, FolderOpen, Heart, ListMusic, Music2,
  Pause, Play, Plus, Search, Sparkles, Upload
} from 'lucide-react';
import {
  EmptyState, SkeletonCards, TrackArtwork, getGreeting
} from './UiKit.jsx';
import { cleanTrackTitle } from './utils/metadata.js';
import RainCanvas from './components/RainCanvas.jsx';

function CountUpNumber({ value }) {
  const target = Number(value) || 0;
  const [display, setDisplay] = useState(target);

  useEffect(() => {
    const reduce = typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (reduce || target <= 0) {
      setDisplay(target);
      return;
    }
    const startVal = 0;
    const duration = 480;
    const started = performance.now();
    let rafId = 0;
    const step = (now) => {
      const p = Math.min(1, (now - started) / duration);
      const eased = 1 - Math.pow(1 - p, 3);
      setDisplay(Math.round(startVal + (target - startVal) * eased));
      if (p < 1) rafId = requestAnimationFrame(step);
    };
    rafId = requestAnimationFrame(step);
    return () => { if (rafId) cancelAnimationFrame(rafId); };
  }, [target]);

  return <span>{display}</span>;
}

const TAMIL_DISCOVERY_PROMPTS = [
  { label: 'Ilaiyaraaja Classics', query: 'Ilaiyaraaja Tamil songs', subtitle: 'Timeless melodies' },
  { label: 'A.R. Rahman Hits', query: 'AR Rahman Tamil hits', subtitle: 'Iconic soundtracks' },
  { label: 'Anirudh Vibes', query: 'Anirudh Tamil songs', subtitle: 'Modern favourites' },
  { label: 'Tamil Night Melody', query: 'Tamil melody songs', subtitle: 'Calm & soulful' }
];

export default function HomeDashboard({
  session,
  songs,
  publicSongs,
  folders,
  publicFolderSongs,
  playlists,
  historyItems,
  recentIds,
  current,
  playing,
  libraryBusy,
  audiusTrending,
  audiusLoading,
  audiusError,
  onRetryAudius,
  onPlaySong,
  onOpenPlaylist,
  onOpenFolder,
  onOpenLibrary,
  onOpenAddSongs,
  onOpenOnlineMusic,
  onOpenSearch,
  onDiscoverQuery,
  onCreatePlaylist,
  onOpenContextMenu,
  getTrackSource,
  getSourceBadgeLabel
}) {
  const activeSongs = useMemo(() => songs.filter(s => !s.deleted_at), [songs]);

  const userName = useMemo(() => {
    const metaName = session?.user?.user_metadata?.full_name || session?.user?.user_metadata?.name;
    if (metaName) return metaName.split(' ')[0];
    const mail = session?.user?.email || '';
    return mail ? mail.split('@')[0] : 'Listener';
  }, [session]);

  const continueItem = current || historyItems[0] || null;

  const recentlyPlayed = useMemo(() => {
    if (historyItems.length > 0) return historyItems.slice(0, 8);
    if (recentIds.length > 0) {
      return recentIds
        .map(id => activeSongs.find(s => s.id === id))
        .filter(Boolean)
        .slice(0, 8);
    }
    return [];
  }, [historyItems, recentIds, activeSongs]);

  const favoriteSongs = useMemo(
    () => activeSongs.filter(s => !!s.favorite).slice(0, 8),
    [activeSongs]
  );

  const recentlyAdded = useMemo(
    () => [...activeSongs]
      .sort((a, b) => new Date(b.created_at || 0) - new Date(a.created_at || 0))
      .slice(0, 8),
    [activeSongs]
  );

  const recommendedSongs = useMemo(() => {
    const seedTracks = [...historyItems.slice(0, 5), ...favoriteSongs.slice(0, 5)];
    if (!seedTracks.length || !activeSongs.length) return [];

    const seedIds = new Set(historyItems.slice(0, 3).map(h => h.id));
    const seedArtists = new Set(
      seedTracks.map(t => String(t.artist || '').trim().toLowerCase()).filter(Boolean)
    );
    const seedAlbums = new Set(
      seedTracks.map(t => String(t.album || '').trim().toLowerCase()).filter(Boolean)
    );
    const seedWords = new Set(
      seedTracks
        .flatMap(t => String(t.title || '').toLowerCase().replace(/[^a-z0-9 ]/g, ' ').split(/\s+/))
        .filter(w => w.length > 2)
    );

    const pool = [
      ...activeSongs,
      ...publicSongs.map(s => ({ ...s, _isPublic: true, source: 'global' }))
    ];

    const seen = new Set();
    const scored = [];
    for (const s of pool) {
      if (seen.has(s.id) || seedIds.has(s.id)) continue;
      seen.add(s.id);
      let score = 0;
      const art = String(s.artist || '').trim().toLowerCase();
      const alb = String(s.album || '').trim().toLowerCase();
      if (art && seedArtists.has(art)) score += 10;
      if (alb && seedAlbums.has(alb)) score += 6;
      const words = String(s.title || '').toLowerCase().replace(/[^a-z0-9 ]/g, ' ').split(/\s+/);
      score += words.filter(w => seedWords.has(w)).length * 2;
      if (s.favorite) score += 2;
      score += Math.min(Number(s.play_count) || 0, 15) * 0.1;
      if (score > 0) scored.push({ song: s, score });
    }
    return scored.sort((a, b) => b.score - a.score).slice(0, 8).map(x => x.song);
  }, [historyItems, favoriteSongs, activeSongs, publicSongs]);

  const tamilLocalTracks = useMemo(() => {
    const tamilRegex = /tamil|ilaiyaraaja|ilayaraja|rahman|anirudh|yuvan|harris|vidyasagar|deva|spb|janaki|chitra|harish|sid sriram|vijay|ajith|vikram|dhanush|[\u0B80-\u0BFF]/i;
    const combined = [
      ...activeSongs,
      ...publicSongs.map(s => ({ ...s, _isPublic: true, source: 'global' }))
    ];
    const seen = new Set();
    return combined.filter(s => {
      if (seen.has(s.id)) return false;
      const hay = `${s.title || ''} ${s.artist || ''} ${s.album || ''} ${s.filename || ''}`;
      if (tamilRegex.test(hay)) {
        seen.add(s.id);
        return true;
      }
      return false;
    }).slice(0, 6);
  }, [activeSongs, publicSongs]);

  function normalizeAudiusTrending(track) {
    const base = track._audiusBase || 'https://discoveryprovider.audius.co/v1';
    const title = track.title || 'Untitled track';
    const artist = track.user?.name || 'Audius artist';
    return {
      id: `online-audius-${track.id}`,
      audiusId: track.id,
      source: 'audius',
      _isOnline: true,
      _source: 'Audius',
      _audiusBase: base,
      title,
      artist,
      album: track.genre || null,
      artwork: track.artwork?.['480x480'] || track.artwork?.['150x150'] || '',
      duration: Number(track.duration) || 0,
      filename: `${title}.mp3`,
      storage_path: `${base}/tracks/${encodeURIComponent(track.id)}/stream?app_name=isai_mazhai`
    };
  }

  function renderTrackCard(track, keyPrefix, idx = 0) {
    const src = getTrackSource(track);
    const active = current?.id === track.id;
    const cleaned = cleanTrackTitle(track.title || track.filename, track.artist || '');
    return (
      <article
        key={`${keyPrefix}-${track.id}`}
        className={`im-home-card im-stagger-item ${active ? 'is-active' : ''}`}
        style={{ '--stagger': Math.min(idx, 11) }}
        onContextMenu={e => onOpenContextMenu?.(e, 'song', track)}
      >
        <div className="im-home-card-art">
          <TrackArtwork track={{ ...track, title: cleaned.title }} size={148} className="im-home-cover" />
          <button
            type="button"
            className="im-card-play"
            onClick={() => onPlaySong(track)}
            title={active && playing ? 'Pause' : 'Play'}
            aria-label={active && playing ? `Pause ${cleaned.title}` : `Play ${cleaned.title}`}
          >
            {active && playing ? <Pause size={18} /> : <Play size={18} />}
          </button>
          <span className={`im-source-pill is-${src}`}>{getSourceBadgeLabel(track)}</span>
        </div>
        <div className="im-home-card-meta">
          <b className="im-clamp-2" title={track.title || track.filename}>{cleaned.title}</b>
          <small>{cleaned.artist || track.filename || 'Unknown artist'}</small>
        </div>
      </article>
    );
  }

  const totalPlays = useMemo(
    () => Math.max(historyItems.length, activeSongs.reduce((sum, s) => sum + (Number(s.play_count) || 0), 0)),
    [activeSongs, historyItems.length]
  );

  const continueClean = continueItem
    ? cleanTrackTitle(continueItem.title || continueItem.filename, continueItem.artist || '')
    : null;

  return (
    <div className="im-home-dashboard im-page-enter">
      <section className="im-home-hero">
        <RainCanvas active={Boolean(playing)} dropCount={18} />
        <div className="im-hero-content">
          <p className="eyebrow">ISAI MAZHAI &middot; PERSONAL CLOUD</p>
          <h1>{getGreeting()}, {userName}</h1>
          <div className="im-home-stats-pills">
            <span><CountUpNumber value={activeSongs.length} /> songs</span>
            <span><CountUpNumber value={playlists.length} /> playlists</span>
            <span><CountUpNumber value={folders.length} /> folders</span>
            <span><CountUpNumber value={totalPlays} /> plays</span>
          </div>
        </div>
        <div className="im-home-hero-actions im-hero-content">
          <button type="button" className="primary" onClick={onOpenAddSongs}>
            <Upload size={16} /> Upload Songs
          </button>
          <button type="button" onClick={onOpenSearch}>
            <Search size={16} /> Search
          </button>
          <button type="button" onClick={onOpenOnlineMusic}>
            <Compass size={16} /> Online Music
          </button>
        </div>
      </section>

      {continueItem && (
        <section className="im-home-section">
          <div className="im-section-head">
            <h2><Play size={18} /> Continue Listening</h2>
          </div>
          <div
            className="im-continue-card"
            onContextMenu={e => onOpenContextMenu?.(e, 'song', continueItem)}
          >
            <TrackArtwork track={{ ...continueItem, title: continueClean.title }} size={76} />
            <div className="im-continue-info">
              <span className={`im-source-pill is-${getTrackSource(continueItem)}`}>
                {getSourceBadgeLabel(continueItem)}
              </span>
              <h3>{continueClean.title}</h3>
              <p>{continueClean.artist || continueItem.filename || 'Unknown artist'}</p>
            </div>
            <button
              type="button"
              className="primary im-continue-btn"
              onClick={() => onPlaySong(continueItem)}
            >
              {current?.id === continueItem.id && playing ? <><Pause size={17} /> Pause</> : <><Play size={17} /> {current?.id === continueItem.id ? 'Resume' : 'Play'}</>}
            </button>
          </div>
        </section>
      )}

      {libraryBusy && activeSongs.length === 0 ? (
        <section className="im-home-section">
          <div className="im-section-head"><h2>Loading your music...</h2></div>
          <SkeletonCards count={4} />
        </section>
      ) : activeSongs.length === 0 && recentlyPlayed.length === 0 ? (
        <section className="im-home-section">
          <EmptyState
            icon={<Music2 size={34} />}
            title="Start building your personal music cloud"
            description="Upload your favourite audio files or ZIP archives, create playlists, or stream Tamil and independent music online."
            actions={[
              { label: 'Upload Song', primary: true, onClick: onOpenAddSongs },
              { label: 'Explore Online Music', onClick: onOpenOnlineMusic },
              { label: 'Create Playlist', onClick: onCreatePlaylist }
            ]}
          />
        </section>
      ) : null}

      <section className="im-home-section">
        <div className="im-section-head">
          <h2><Clock size={18} /> Recently Played</h2>
          {recentlyPlayed.length > 0 && (
            <button type="button" className="im-link-btn" onClick={() => onOpenLibrary('recent')}>View all</button>
          )}
        </div>
        {recentlyPlayed.length > 0 ? (
          <div className="im-home-grid">
            {recentlyPlayed.map(item => renderTrackCard(item, 'recent'))}
          </div>
        ) : (
          <EmptyState
            icon={<Clock size={26} />}
            title="No listening history yet"
            description="Tracks you play across your library, Global Music, Audius, or YouTube will appear here."
            actions={[{ label: 'Browse Library', onClick: () => onOpenLibrary('all') }]}
          />
        )}
      </section>

      <section className="im-home-section">
        <div className="im-section-head">
          <h2><Heart size={18} /> Your Favourite Songs</h2>
          {favoriteSongs.length > 0 && (
            <button type="button" className="im-link-btn" onClick={() => onOpenLibrary('favorites')}>View all</button>
          )}
        </div>
        {favoriteSongs.length > 0 ? (
          <div className="im-home-grid">
            {favoriteSongs.map(song => renderTrackCard(song, 'fav'))}
          </div>
        ) : (
          <EmptyState
            icon={<Heart size={26} />}
            title="No favourite songs yet"
            description="Tap the heart icon on any song in your library to pin it here."
            actions={[{ label: 'Go to All Songs', onClick: () => onOpenLibrary('all') }]}
          />
        )}
      </section>

      <section className="im-home-section">
        <div className="im-section-head">
          <h2><ListMusic size={18} /> Your Playlists</h2>
          <button type="button" className="im-link-btn" onClick={onCreatePlaylist}>
            <Plus size={14} /> New Playlist
          </button>
        </div>
        {playlists.length > 0 ? (
          <div className="im-home-mini-grid">
            {playlists.map(p => {
              const total = (p.song_ids || []).length + (p.shared_song_ids || []).length;
              return (
                <button
                  type="button"
                  key={p.id}
                  className="im-home-tile"
                  onClick={() => onOpenPlaylist(p)}
                  onContextMenu={e => onOpenContextMenu?.(e, 'playlist', p)}
                >
                  <div className="im-tile-icon"><ListMusic size={20} /></div>
                  <div className="im-tile-meta">
                    <b>{p.name}</b>
                    <small>{total} {total === 1 ? 'song' : 'songs'}</small>
                  </div>
                </button>
              );
            })}
          </div>
        ) : (
          <EmptyState
            icon={<ListMusic size={26} />}
            title="No playlists yet"
            description="Group songs from your library and Global Music into custom playlists."
            actions={[{ label: 'Create Playlist', primary: true, onClick: onCreatePlaylist }]}
          />
        )}
      </section>

      {folders.length > 0 && (
        <section className="im-home-section">
          <div className="im-section-head">
            <h2><FolderOpen size={18} /> Personal &amp; Shared Folders</h2>
          </div>
          <div className="im-home-mini-grid">
            {folders.map(f => {
              const count = activeSongs.filter(s => s.folder_id === f.id).length +
                (f.is_public ? publicFolderSongs.filter(l => l.folder_id === f.id).length : 0);
              return (
                <button
                  type="button"
                  key={f.id}
                  className="im-home-tile"
                  onClick={() => onOpenFolder(f)}
                  onContextMenu={e => onOpenContextMenu?.(e, 'folder', f)}
                >
                  <div className="im-tile-icon"><FolderOpen size={20} /></div>
                  <div className="im-tile-meta">
                    <b>{f.name}</b>
                    <small>{count} {count === 1 ? 'song' : 'songs'} &middot; {f.is_public ? 'Public' : 'Private'}</small>
                  </div>
                </button>
              );
            })}
          </div>
        </section>
      )}

      {recentlyAdded.length > 0 && (
        <section className="im-home-section">
          <div className="im-section-head">
            <h2><Plus size={18} /> Recently Added</h2>
            <button type="button" className="im-link-btn" onClick={() => onOpenLibrary('all')}>View all</button>
          </div>
          <div className="im-home-grid">
            {recentlyAdded.map(song => renderTrackCard(song, 'added'))}
          </div>
        </section>
      )}

      {recommendedSongs.length > 0 && (
        <section className="im-home-section">
          <div className="im-section-head">
            <h2><Sparkles size={18} /> Recommended for You</h2>
          </div>
          <div className="im-home-grid">
            {recommendedSongs.map(song => renderTrackCard(song, 'rec'))}
          </div>
        </section>
      )}

      <section className="im-home-section">
        <div className="im-section-head">
          <h2><Compass size={18} /> Discover Tamil Music</h2>
          <button type="button" className="im-link-btn" onClick={() => onDiscoverQuery('Tamil hit songs')}>Search YouTube &amp; Audius</button>
        </div>
        <div className="im-tamil-prompts">
          {TAMIL_DISCOVERY_PROMPTS.map(item => (
            <button
              type="button"
              key={item.label}
              className="im-tamil-chip-card"
              onClick={() => onDiscoverQuery(item.query)}
            >
              <b>{item.label}</b>
              <small>{item.subtitle}</small>
            </button>
          ))}
        </div>
        {tamilLocalTracks.length > 0 && (
          <div className="im-home-grid" style={{ marginTop: 14 }}>
            {tamilLocalTracks.map(song => renderTrackCard(song, 'tamil'))}
          </div>
        )}
      </section>

      <section className="im-home-section">
        <div className="im-section-head">
          <h2><Sparkles size={18} /> Popular Audius Tracks</h2>
          <button type="button" className="im-link-btn" onClick={onOpenOnlineMusic}>Explore Online Music</button>
        </div>
        {audiusLoading ? (
          <SkeletonCards count={4} />
        ) : audiusError ? (
          <EmptyState
            icon={<Compass size={26} />}
            title="Could not load trending Audius tracks"
            description={audiusError}
            actions={[{ label: 'Retry', onClick: onRetryAudius }]}
          />
        ) : audiusTrending.length > 0 ? (
          <div className="im-home-grid">
            {audiusTrending.slice(0, 8).map(track => {
              const normalized = normalizeAudiusTrending(track);
              const active = current?.id === normalized.id;
              return (
                <article
                  key={track.id}
                  className={`im-home-card ${active ? 'is-active' : ''}`}
                  onContextMenu={e => onOpenContextMenu?.(e, 'song', normalized)}
                >
                  <div className="im-home-card-art">
                    <TrackArtwork track={normalized} size={148} className="im-home-cover" />
                    <button
                      type="button"
                      className="im-card-play"
                      onClick={() => onPlaySong(normalized)}
                      title={active && playing ? 'Pause' : 'Play'}
                    >
                      {active && playing ? <Pause size={18} /> : <Play size={18} />}
                    </button>
                    <span className="im-source-pill is-audius">Audius &middot; {formatDuration(normalized.duration)}</span>
                  </div>
                  <div className="im-home-card-meta">
                    <b title={normalized.title}>{normalized.title}</b>
                    <small>{normalized.artist}</small>
                  </div>
                </article>
              );
            })}
          </div>
        ) : null}
      </section>
    </div>
  );
}
