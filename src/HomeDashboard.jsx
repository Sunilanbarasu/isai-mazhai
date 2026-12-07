import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronLeft, ChevronRight, Clock, Compass, Disc3, FolderOpen, Globe2, Heart, ListMusic,
  MoreHorizontal, Music2, Pause, Play, Plus, Search, Sparkles, Upload
} from 'lucide-react';
import {
  EmptyState, SkeletonCards, TrackArtwork, getGreeting
} from './UiKit.jsx';
import { EqualizerBars } from './components/Primitives.jsx';
import { cleanTrackTitle, formatDisplayName } from './utils/metadata.js';
import { useMotion } from './utils/motion.js';
import RainCanvas from './components/RainCanvas.jsx';

const TAMIL_MOODS = [
  { label: 'Rain Melodies', query: 'Tamil rain melody', sub: 'Monsoon night listening', icon: '🌧️', tone: '#39D7E8' },
  { label: 'Kollywood Hits', query: 'Tamil film hits', sub: 'Kollywood chart-toppers', icon: '🎬', tone: '#FFB84D' },
  { label: 'Love', query: 'Tamil romantic melody', sub: 'Love & evergreen duets', icon: '❤️', tone: '#FB7185' },
  { label: 'Devotional', query: 'Tamil devotional songs', sub: 'Bhakti & spiritual', icon: '🙏', tone: '#7C5CFF' },
  { label: 'Focus', query: 'Tamil instrumental focus', sub: 'Study & work calm', icon: '🎯', tone: '#34D399' },
  { label: 'Party', query: 'Tamil kuthu dance', sub: 'High energy celebration', icon: '⚡', tone: '#F59E0B' },
  { label: 'Nostalgia', query: '90s Tamil classics', sub: 'Ilaiyaraaja & SPB evergreens', icon: '📼', tone: '#EC4899' },
  { label: 'Instrumental', query: 'Tamil instrumental music', sub: 'Flute, veena & strings', icon: '🎻', tone: '#10B981' }
];

const INDIAN_DISCOVERY = [
  { label: 'Tamil', query: 'Tamil hit songs', sub: 'Kollywood & Classics', lang: 'tamil', tone: '#7C5CFF' },
  { label: 'Telugu', query: 'Telugu melody hits', sub: 'Tollywood Vibes', lang: 'telugu', tone: '#3B82F6' },
  { label: 'Hindi', query: 'Hindi soulful songs', sub: 'Bollywood & Indie', lang: 'hindi', tone: '#EC4899' },
  { label: 'Malayalam', query: 'Malayalam melody songs', sub: 'Monsoon Acoustic', lang: 'malayalam', tone: '#10B981' },
  { label: 'Kannada', query: 'Kannada hit songs', sub: 'Sandalwood Mix', lang: 'kannada', tone: '#F59E0B' }
];

const INTERNATIONAL_DISCOVERY = [
  { label: 'English Pop & Indie', query: 'English acoustic pop', sub: 'International Mix', lang: 'english' },
  { label: 'Ambient & Lo-Fi', query: 'ambient lo-fi instrumental', sub: 'Deep Focus & Calm', lang: 'all' },
  { label: 'Instrumental Piano', query: 'solo piano instrumental', sub: 'Late Night Strings', lang: 'all' }
];

const MOOD_VIBES = [
  { label: 'Late Night Rain', query: 'Tamil night melody', sub: 'Soft acoustic & soul', emoji: '🌧️' },
  { label: 'High Energy Kuthu', query: 'Tamil kuthu dance', sub: 'Fast rhythm beats', emoji: '⚡' },
  { label: '90s Gold Classics', query: 'Ilaiyaraaja SPB 90s Tamil', sub: 'Nostalgic evergreens', emoji: '📼' },
  { label: 'Peaceful & Calm', query: 'peaceful instrumental melody', sub: 'Gentle & serene', emoji: '🌙' },
  { label: 'Fresh Independent', query: 'independent ambient indie', sub: 'Audius & Creative Commons', emoji: '🎧' }
];

function CountUpNumber({ value }) {
  const target = Number(value) || 0;
  const motion = useMotion();
  const [display, setDisplay] = useState(target);

  useEffect(() => {
    if (motion.isOff || target <= 0) {
      setDisplay(target);
      return;
    }
    const duration = 480;
    const started = performance.now();
    let rafId = 0;
    const step = (now) => {
      const p = Math.min(1, (now - started) / duration);
      const eased = 1 - Math.pow(1 - p, 3);
      setDisplay(Math.round(target * eased));
      if (p < 1) rafId = requestAnimationFrame(step);
    };
    rafId = requestAnimationFrame(step);
    return () => { if (rafId) cancelAnimationFrame(rafId); };
  }, [target, motion.isOff]);

  return <span>{display}</span>;
}

function CarouselScroller({ children }) {
  const trackRef = useRef(null);
  const motion = useMotion();

  function scrollByDir(dir) {
    const el = trackRef.current;
    if (!el) return;
    el.scrollBy({
      left: dir * Math.max(240, Math.round(el.clientWidth * 0.72)),
      behavior: motion.isOff ? 'auto' : 'smooth'
    });
  }

  return (
    <div className="im-carousel-wrap">
      <button
        type="button"
        className="im-carousel-arrow is-left"
        onClick={() => scrollByDir(-1)}
        aria-label="Scroll left"
        title="Scroll left"
      >
        <ChevronLeft size={18} />
      </button>
      <div ref={trackRef} className="im-home-carousel im-carousel-snap">
        {children}
      </div>
      <button
        type="button"
        className="im-carousel-arrow is-right"
        onClick={() => scrollByDir(1)}
        aria-label="Scroll right"
        title="Scroll right"
      >
        <ChevronRight size={18} />
      </button>
    </div>
  );
}

export default function HomeDashboard({
  session,
  songs,
  publicSongs,
  folders,
  publicFolderSongs,
  playlists,
  libraryCounts,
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
  onPlayAlbum,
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
  const motion = useMotion();
  const heroRef = useRef(null);
  const heroPointerRafRef = useRef(0);

  useEffect(() => () => {
    if (heroPointerRafRef.current) cancelAnimationFrame(heroPointerRafRef.current);
  }, []);

  function handleHeroPointerMove(e) {
    if (!motion.isExtreme || motion.isMobile || !heroRef.current) return;
    const el = heroRef.current;
    const cx = e.clientX;
    const cy = e.clientY;
    if (heroPointerRafRef.current) return;
    heroPointerRafRef.current = requestAnimationFrame(() => {
      heroPointerRafRef.current = 0;
      const rect = el.getBoundingClientRect();
      const rx = ((cx - rect.left) / Math.max(1, rect.width));
      const ry = ((cy - rect.top) / Math.max(1, rect.height));
      el.style.setProperty('--hero-mx', `${Math.round(rx * 100)}%`);
      el.style.setProperty('--hero-my', `${Math.round(ry * 100)}%`);
      el.style.setProperty('--hero-px', `${((rx - 0.5) * 14).toFixed(1)}px`);
      el.style.setProperty('--hero-py', `${((ry - 0.5) * 10).toFixed(1)}px`);
    });
  }

  function handleHeroPointerLeave() {
    if (!heroRef.current) return;
    heroRef.current.style.setProperty('--hero-mx', '50%');
    heroRef.current.style.setProperty('--hero-my', '30%');
    heroRef.current.style.setProperty('--hero-px', '0px');
    heroRef.current.style.setProperty('--hero-py', '0px');
  }

  const activeSongs = useMemo(() => songs.filter(s => !s.deleted_at), [songs]);

  const userName = useMemo(() => {
    const cleanName = formatDisplayName(session?.user);
    return cleanName.split(' ')[0] || 'Listener';
  }, [session]);

  const continueItem = current || historyItems[0] || null;

  const recentlyPlayed = useMemo(() => {
    if (historyItems.length > 0) return historyItems.slice(0, 10);
    if (recentIds.length > 0) {
      return recentIds
        .map(id => activeSongs.find(s => s.id === id))
        .filter(Boolean)
        .slice(0, 10);
    }
    return [];
  }, [historyItems, recentIds, activeSongs]);

  const favoriteSongs = useMemo(
    () => activeSongs.filter(s => !!s.favorite).slice(0, 10),
    [activeSongs]
  );

  const newReleases = useMemo(
    () => [...activeSongs, ...publicSongs.map(s => ({ ...s, _isPublic: true, source: 'global' }))]
      .sort((a, b) => new Date(b.created_at || 0) - new Date(a.created_at || 0))
      .slice(0, 10),
    [activeSongs, publicSongs]
  );

  const recommendedSongs = useMemo(() => {
    const seedTracks = [...historyItems.slice(0, 5), ...favoriteSongs.slice(0, 5)];
    const pool = [
      ...activeSongs,
      ...publicSongs.map(s => ({ ...s, _isPublic: true, source: 'global' }))
    ];
    if (!pool.length) return [];
    if (!seedTracks.length) {
      return [...pool]
        .sort((a, b) => (Number(b.play_count) || 0) - (Number(a.play_count) || 0))
        .slice(0, 10);
    }

    const seedIds = new Set(historyItems.slice(0, 3).map(h => h.id));
    const seedArtists = new Set(seedTracks.map(t => String(t.artist || '').trim().toLowerCase()).filter(Boolean));
    const seedAlbums = new Set(seedTracks.map(t => String(t.album || '').trim().toLowerCase()).filter(Boolean));
    const seedWords = new Set(
      seedTracks
        .flatMap(t => String(t.title || '').toLowerCase().replace(/[^a-z0-9 ]/g, ' ').split(/\s+/))
        .filter(w => w.length > 2)
    );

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
    return scored.sort((a, b) => b.score - a.score).slice(0, 10).map(x => x.song);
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
    }).slice(0, 8);
  }, [activeSongs, publicSongs]);

  const popularArtists = useMemo(() => {
    const artistMap = new Map();
    const allTracks = [...activeSongs, ...publicSongs, ...audiusTrending];
    allTracks.forEach(item => {
      const cleaned = cleanTrackTitle(item.title || item.filename, item.artist || item.user?.name || '');
      const name = (cleaned.artist || '').trim();
      if (!name || /^unknown/i.test(name)) return;
      const key = name.toLowerCase();
      const prev = artistMap.get(key) || { name, count: 0, artwork: item.artwork || item.artwork?.['150x150'] || '' };
      prev.count += 1;
      if (!prev.artwork && typeof item.artwork === 'string') prev.artwork = item.artwork;
      artistMap.set(key, prev);
    });
    return [...artistMap.values()].sort((a, b) => b.count - a.count).slice(0, 8);
  }, [activeSongs, publicSongs, audiusTrending]);

  const featuredAlbums = useMemo(() => {
    const albumMap = new Map();
    const pool = [
      ...activeSongs,
      ...publicSongs.map(s => ({ ...s, _isPublic: true, source: 'global' }))
    ];
    pool.forEach(item => {
      const cleaned = cleanTrackTitle(item.title || item.filename, item.artist || '', item.album || '');
      const albumName = (cleaned.album || '').trim();
      if (!albumName) return;
      const key = albumName.toLowerCase();
      const entry = albumMap.get(key) || {
        name: albumName,
        artist: cleaned.artist || '',
        artwork: item.artwork || '',
        tracks: []
      };
      if (!entry.artist && cleaned.artist) entry.artist = cleaned.artist;
      if (!entry.artwork && item.artwork) entry.artwork = item.artwork;
      entry.tracks.push(item);
      albumMap.set(key, entry);
    });
    return [...albumMap.values()].sort((a, b) => b.tracks.length - a.tracks.length).slice(0, 8);
  }, [activeSongs, publicSongs]);

  const spotlightTrack = current || recentlyPlayed[0] || recommendedSongs[0] || newReleases[0] || null;
  const spotlightClean = spotlightTrack
    ? cleanTrackTitle(spotlightTrack.title || spotlightTrack.filename, spotlightTrack.artist || '')
    : null;

  const quickPicks = useMemo(() => {
    const picks = [];
    playlists.slice(0, 2).forEach(p => {
      const count = libraryCounts?.byPlaylist?.[p.id] ?? ((p.song_ids || []).length + (p.shared_song_ids || []).length);
      picks.push({ kind: 'playlist', id: `pl-${p.id}`, title: p.name, sub: `${count} ${count === 1 ? 'song' : 'songs'}`, payload: p });
    });
    const trackPool = [...favoriteSongs, ...recentlyPlayed, ...newReleases];
    const seen = new Set();
    for (const s of trackPool) {
      if (picks.length >= 6) break;
      if (!s || seen.has(s.id)) continue;
      seen.add(s.id);
      const cleaned = cleanTrackTitle(s.title || s.filename, s.artist || '');
      picks.push({ kind: 'song', id: `qp-${s.id}`, title: cleaned.title, sub: cleaned.artist || 'Quick Play', payload: s });
    }
    return picks;
  }, [playlists, libraryCounts, favoriteSongs, recentlyPlayed, newReleases]);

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
      storage_path: `${base}/tracks/${encodeURIComponent(track.id)}/stream?app_name=isai_mazhai`,
      is_downloadable: track.is_downloadable === true,
      is_download_gated: track.is_download_gated === true,
      access: track.access || null,
      download: track.download || null
    };
  }

  function renderTrackCard(track, keyPrefix, idx = 0) {
    const src = getTrackSource(track);
    const active = current?.id === track.id;
    const cleaned = cleanTrackTitle(track.title || track.filename, track.artist || '');
    return (
      <article
        key={`${keyPrefix}-${track.id}`}
        className={`im-home-card im-stagger-item ${active ? 'is-active' : ''} ${active && playing ? 'is-playing-row' : ''}`}
        style={{ '--stagger': Math.min(idx, 11) }}
        onContextMenu={e => onOpenContextMenu?.(e, 'song', track)}
      >
        <div className="im-home-card-art">
          <TrackArtwork track={{ ...track, title: cleaned.title }} size={154} className="im-home-cover" />
          {active && playing && (
            <span className="im-card-eq-pill" aria-hidden="true">
              <EqualizerBars playing />
            </span>
          )}
          <button
            type="button"
            className="im-card-play"
            onClick={(e) => { e.stopPropagation(); onPlaySong(track); }}
            title={active && playing ? 'Pause' : 'Play'}
            aria-label={active && playing ? `Pause ${cleaned.title}` : `Play ${cleaned.title}`}
          >
            {active && playing ? <Pause size={18} /> : <Play size={18} />}
          </button>
          {onOpenContextMenu && (
            <button
              type="button"
              className="im-card-more"
              onClick={(e) => { e.stopPropagation(); onOpenContextMenu(e, 'song', track); }}
              title="Song options"
              aria-label={`Options for ${cleaned.title}`}
            >
              <MoreHorizontal size={16} />
            </button>
          )}
          <span className={`im-source-pill is-${src}`}>{getSourceBadgeLabel(track)}</span>
        </div>
        <div className="im-home-card-meta">
          <b className="im-clamp-2" title={track.title || track.filename}>{cleaned.title}</b>
          {(cleaned.artist || cleaned.album) && (
            <small>{cleaned.artist || cleaned.album}</small>
          )}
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
      <section
        ref={heroRef}
        className={`im-home-hero im-hero-parallax ${playing ? 'is-playing' : 'is-idle'}`}
        onPointerMove={handleHeroPointerMove}
        onPointerLeave={handleHeroPointerLeave}
      >
        <span className="im-hero-spot-glow" aria-hidden="true" />
        <span className="im-hero-sweep" aria-hidden="true" />
        <RainCanvas
          active={Boolean(playing)}
          dropCount={motion.isExtreme ? 22 : 16}
          glintCount={motion.isExtreme ? 16 : 8}
        />
        <div className="im-hero-left im-hero-content">
          <p className="eyebrow">ISAI MAZHAI &middot; PERSONAL CLOUD</p>
          <h1>{getGreeting()}, {userName}</h1>
          <div className="im-home-stats-pills">
            <span><CountUpNumber value={libraryCounts?.all ?? activeSongs.length} /> songs</span>
            <span><CountUpNumber value={playlists.length} /> playlists</span>
            <span><CountUpNumber value={folders.length} /> folders</span>
            <span><CountUpNumber value={totalPlays} /> plays</span>
          </div>
          <div className="im-home-hero-actions">
            <button type="button" className="primary" onClick={onOpenAddSongs}>
              <Upload size={16} /> Upload Music
            </button>
            <button type="button" onClick={onOpenSearch}>
              <Search size={16} /> Global Search
            </button>
            <button type="button" onClick={onOpenOnlineMusic}>
              <Compass size={16} /> Online Music
            </button>
          </div>
        </div>
        {spotlightTrack && spotlightClean && (
          <div className="im-hero-spotlight im-hero-content">
            <TrackArtwork track={{ ...spotlightTrack, title: spotlightClean.title }} size={56} />
            <div className="im-hero-spot-meta">
              <small>FEATURED SPOTLIGHT</small>
              <b className="im-clamp-2" title={spotlightClean.title}>{spotlightClean.title}</b>
              <span>{spotlightClean.artist || 'Isai Mazhai'}</span>
            </div>
            <button
              type="button"
              className="im-hero-spot-play"
              onClick={() => onPlaySong(spotlightTrack)}
              title={current?.id === spotlightTrack.id && playing ? 'Pause spotlight' : 'Play spotlight'}
              aria-label="Play featured spotlight track"
            >
              {current?.id === spotlightTrack.id && playing ? <Pause size={18} /> : <Play size={18} />}
            </button>
          </div>
        )}
      </section>

      {/* Tamil Mood Discovery Cards */}
      <section className="im-home-section">
        <div className="im-section-head">
          <h2><Compass size={18} /> Tamil Mood Discovery</h2>
        </div>
        <div className="im-mood-grid">
          {TAMIL_MOODS.map((mood, idx) => (
            <button
              type="button"
              key={mood.label}
              className="im-mood-card"
              style={{ '--mood-tone': mood.tone }}
              onClick={() => onDiscoverQuery(mood.query)}
              aria-label={mood.label}
            >
              <span className="im-mood-icon">{mood.icon}</span>
              <div className="im-mood-meta">
                <b>{mood.label}</b>
                <small>{mood.sub}</small>
              </div>
              <span className="im-mood-play"><Play size={14} /></span>
            </button>
          ))}
        </div>
      </section>

      {quickPicks.length > 0 && (
        <section className="im-home-section">
          <div className="im-quick-picks-grid">
            {quickPicks.map(qp => (
              <button
                type="button"
                key={qp.id}
                className="im-quick-pick-card"
                onClick={() => (qp.kind === 'playlist' ? onOpenPlaylist(qp.payload) : onPlaySong(qp.payload))}
              >
                {qp.kind === 'song' ? (
                  <TrackArtwork track={{ ...qp.payload, title: qp.title }} size={48} />
                ) : (
                  <div className="im-qp-icon"><ListMusic size={20} /></div>
                )}
                <div className="im-qp-meta">
                  <b>{qp.title}</b>
                  <small>{qp.sub}</small>
                </div>
                <span className="im-qp-play"><Play size={14} /></span>
              </button>
            ))}
          </div>
        </section>
      )}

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
              {(continueClean.artist || continueClean.album) && (
                <p>{[continueClean.artist, continueClean.album].filter(Boolean).join(' \u00b7 ')}</p>
              )}
            </div>
            <button
              type="button"
              className="primary im-continue-btn"
              onClick={() => onPlaySong(continueItem)}
            >
              {current?.id === continueItem.id && playing ? <><Pause size={17} /> Pause</> : <><Play size={17} /> {current?.id === continueItem.id ? 'Resume' : 'Play'}</>}
            </button>
            {onOpenContextMenu && (
              <button
                type="button"
                className="iconbtn im-continue-more"
                onClick={(e) => { e.stopPropagation(); onOpenContextMenu(e, 'song', continueItem); }}
                title="Song options"
                aria-label={`Options for ${continueClean.title}`}
              >
                <MoreHorizontal size={18} />
              </button>
            )}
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
            compact
            icon={<Music2 size={30} />}
            title="Start building your cloud music collection"
            description="Upload audio files or explore Tamil, Indian, and international streams across connected services."
            actions={[
              { label: 'Upload Song', primary: true, onClick: onOpenAddSongs },
              { label: 'Explore Online Music', onClick: onOpenOnlineMusic }
            ]}
          />
        </section>
      ) : null}

      {recentlyPlayed.length > 0 && (
        <section className="im-home-section">
          <div className="im-section-head">
            <h2><Clock size={18} /> Recently Played</h2>
            <button type="button" className="im-link-btn" onClick={() => onOpenLibrary('recent')}>View all</button>
          </div>
          <CarouselScroller>
            {recentlyPlayed.map((item, idx) => renderTrackCard(item, 'recent', idx))}
          </CarouselScroller>
        </section>
      )}

      {recommendedSongs.length > 0 && (
        <section className="im-home-section">
          <div className="im-section-head">
            <h2><Sparkles size={18} /> Made For You</h2>
          </div>
          <CarouselScroller>
            {recommendedSongs.map((song, idx) => renderTrackCard(song, 'rec', idx))}
          </CarouselScroller>
        </section>
      )}

      <section className="im-home-section">
        <div className="im-section-head">
          <h2><Sparkles size={18} /> Trending Songs</h2>
          <button type="button" className="im-link-btn" onClick={onOpenOnlineMusic}>Explore Online Music</button>
        </div>
        {audiusLoading ? (
          <SkeletonCards count={4} />
        ) : audiusError ? (
          <EmptyState
            compact
            title="Trending streams unavailable right now"
            description={audiusError}
            actions={[{ label: 'Retry', onClick: onRetryAudius }]}
          />
        ) : audiusTrending.length > 0 ? (
          <div className="im-home-carousel">
            {audiusTrending.slice(0, 10).map((t, idx) => {
              const normalized = normalizeAudiusTrending(t);
              return renderTrackCard(normalized, 'aud', idx);
            })}
          </div>
        ) : (
          <EmptyState
            compact
            title="Trending songs unavailable right now"
            description="Open Online Music to search YouTube, Spotify Embeds, Audius, Jamendo, iTunes & Archive."
            actions={[{ label: 'Open Online Music', primary: true, onClick: onOpenOnlineMusic }]}
          />
        )}
      </section>

      <section className="im-home-section">
        <div className="im-section-head">
          <h2><Globe2 size={18} /> Trending Tamil Songs &amp; Indian Languages</h2>
          <button type="button" className="im-link-btn" onClick={() => onDiscoverQuery('Tamil hit songs')}>Search Tamil hits</button>
        </div>
        <div className="im-lang-discovery-grid">
          {INDIAN_DISCOVERY.map(item => (
            <button
              type="button"
              key={item.label}
              className="im-lang-card"
              style={{ '--lang-tone': item.tone }}
              onClick={() => onDiscoverQuery(item.query)}
            >
              <b>{item.label}</b>
              <small>{item.sub}</small>
            </button>
          ))}
        </div>
        {tamilLocalTracks.length > 0 && (
          <div className="im-home-carousel" style={{ marginTop: 12 }}>
            {tamilLocalTracks.map((song, idx) => renderTrackCard(song, 'tamil', idx))}
          </div>
        )}
      </section>

      <section className="im-home-section">
        <div className="im-section-head">
          <h2><Compass size={18} /> Mood-Based Playlists &amp; International Hits</h2>
        </div>
        <div className="im-tamil-prompts">
          {MOOD_VIBES.map(m => (
            <button
              type="button"
              key={m.label}
              className="im-tamil-chip-card"
              onClick={() => onDiscoverQuery(m.query)}
            >
              <span>{m.emoji}</span>
              <div>
                <b>{m.label}</b>
                <small>{m.sub}</small>
              </div>
            </button>
          ))}
          {INTERNATIONAL_DISCOVERY.map(m => (
            <button
              type="button"
              key={m.label}
              className="im-tamil-chip-card"
              onClick={() => onDiscoverQuery(m.query)}
            >
              <div>
                <b>{m.label}</b>
                <small>{m.sub}</small>
              </div>
            </button>
          ))}
        </div>
      </section>

      {featuredAlbums.length > 0 && (
        <section className="im-home-section">
          <div className="im-section-head">
            <h2><Disc3 size={18} /> Featured Albums</h2>
          </div>
          <CarouselScroller>
            {featuredAlbums.map((alb, idx) => (
              <article
                key={alb.name}
                className="im-home-card im-stagger-item"
                style={{ '--stagger': Math.min(idx, 11) }}
              >
                <div className="im-home-card-art">
                  <TrackArtwork track={{ title: alb.name, artwork: alb.artwork }} size={154} className="im-home-cover" />
                  <button
                    type="button"
                    className="im-card-play"
                    onClick={() => (onPlayAlbum ? onPlayAlbum(alb.tracks) : onPlaySong(alb.tracks[0]))}
                    title={`Play ${alb.name}`}
                    aria-label={`Play album ${alb.name}`}
                  >
                    <Play size={18} />
                  </button>
                </div>
                <div className="im-home-card-meta">
                  <b className="im-clamp-2" title={alb.name}>{alb.name}</b>
                  <small>{alb.artist} &middot; {alb.tracks.length} {alb.tracks.length === 1 ? 'track' : 'tracks'}</small>
                </div>
              </article>
            ))}
          </CarouselScroller>
        </section>
      )}

      {popularArtists.length > 0 && (
        <section className="im-home-section">
          <div className="im-section-head">
            <h2><Disc3 size={18} /> Popular Artists in Your Orbit</h2>
          </div>
          <div className="im-artists-strip">
            {popularArtists.map(a => (
              <button
                type="button"
                key={a.name}
                className="im-artist-pill-card"
                onClick={() => onDiscoverQuery(a.name)}
              >
                <TrackArtwork track={{ title: a.name, artwork: a.artwork }} size={54} className="im-artist-avatar" />
                <b>{a.name}</b>
                <small>{a.count} {a.count === 1 ? 'track' : 'tracks'}</small>
              </button>
            ))}
          </div>
        </section>
      )}

      {favoriteSongs.length > 0 && (
        <section className="im-home-section">
          <div className="im-section-head">
            <h2><Heart size={18} /> Your Favourite Songs</h2>
            <button type="button" className="im-link-btn" onClick={() => onOpenLibrary('favorites')}>View all</button>
          </div>
          <CarouselScroller>
            {favoriteSongs.map((song, idx) => renderTrackCard(song, 'fav', idx))}
          </CarouselScroller>
        </section>
      )}

      {newReleases.length > 0 && (
        <section className="im-home-section">
          <div className="im-section-head">
            <h2><Plus size={18} /> New Releases &amp; Recently Added</h2>
            <button type="button" className="im-link-btn" onClick={() => onOpenLibrary('all')}>View all</button>
          </div>
          <CarouselScroller>
            {newReleases.map((song, idx) => renderTrackCard(song, 'added', idx))}
          </CarouselScroller>
        </section>
      )}

      <section className="im-home-section">
        <div className="im-section-head">
          <h2><ListMusic size={18} /> Featured &amp; Personal Playlists</h2>
          <button type="button" className="im-link-btn" onClick={onCreatePlaylist}>
            <Plus size={14} /> New Playlist
          </button>
        </div>
        {playlists.length > 0 ? (
          <div className="im-home-mini-grid">
            {playlists.map(p => {
              const total = libraryCounts?.byPlaylist?.[p.id] ?? ((p.song_ids || []).length + (p.shared_song_ids || []).length);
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
            compact
            icon={<ListMusic size={24} />}
            title="No custom playlists yet"
            description="Create a playlist to save songs across Personal & Global libraries."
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
              const count = libraryCounts?.byFolder?.[f.id] ?? (activeSongs.filter(s => s.folder_id === f.id).length +
                (f.is_public ? publicFolderSongs.filter(l => l.folder_id === f.id).length : 0));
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
    </div>
  );
}
