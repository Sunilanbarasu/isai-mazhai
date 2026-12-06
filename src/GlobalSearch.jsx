import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Clock, ListMusic, MoreHorizontal, Pause, Play, Search, Sparkles, X } from 'lucide-react';
import { EmptyState, SkeletonRows, TrackArtwork, formatDuration } from './UiKit.jsx';
import { cleanTrackTitle } from './utils/metadata.js';

const decode = s => String(s || '')
  .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
  .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCharCode(parseInt(n, 16)))
  .replace(/&quot;/g, '"')
  .replace(/&apos;/g, "'")
  .replace(/&lt;/g, '<')
  .replace(/&gt;/g, '>')
  .replace(/&amp;/g, '&');

const isShortVideo = v => {
  const title = String(v?.title || '');
  const desc = String(v?.description || '');
  const watchUrl = String(v?.watchUrl || '');
  const dur = Number(v?.durationSeconds || 0);
  if (/#shorts?\b/i.test(title) || /#shorts?\b/i.test(desc)) return true;
  if (/youtube\.com\/shorts\//i.test(watchUrl)) return true;
  if (dur > 0 && dur < 75) return true;
  return false;
};

export default function GlobalSearch({
  supabase,
  songs,
  publicSongs,
  current,
  playing,
  initialQuery = '',
  sourceFilter = 'all',
  onSourceFilterChange,
  onPlaySong,
  onPlayNext,
  onAddToQueue,
  onOpenContextMenu
}) {
  const [query, setQuery] = useState(initialQuery);
  const [typeFilter, setTypeFilter] = useState('all'); // all | songs | playlists | artists
  const [suggestionsOpen, setSuggestionsOpen] = useState(false);
  const [activeSuggestionIdx, setActiveSuggestionIdx] = useState(-1);
  const [searchHistory, setSearchHistory] = useState(() => {
    try {
      const raw = JSON.parse(localStorage.getItem('im-search-history-v1') || '[]');
      return Array.isArray(raw) ? raw.slice(0, 12) : [];
    } catch {
      return [];
    }
  });

  const [audiusResults, setAudiusResults] = useState([]);
  const [audiusLoading, setAudiusLoading] = useState(false);
  const [audiusError, setAudiusError] = useState('');

  const [ytSongs, setYtSongs] = useState([]);
  const [ytPlaylists, setYtPlaylists] = useState([]);
  const [ytLoading, setYtLoading] = useState(false);
  const [ytError, setYtError] = useState('');
  const [hasSearchedOnline, setHasSearchedOnline] = useState(false);

  const inputRef = useRef(null);
  const audiusCacheRef = useRef(new Map());
  const ytCacheRef = useRef(new Map());
  const audiusReqIdRef = useRef(0);
  const ytReqIdRef = useRef(0);

  useEffect(() => {
    if (initialQuery) {
      setQuery(initialQuery);
      runOnlineSearch(initialQuery, true);
    }
  }, [initialQuery]);

  useEffect(() => {
    try {
      localStorage.setItem('im-search-history-v1', JSON.stringify(searchHistory));
    } catch {
      // Ignore storage error
    }
  }, [searchHistory]);

  function pushSearchHistory(term) {
    const clean = term.trim();
    if (!clean) return;
    setSearchHistory(prev => [clean, ...prev.filter(x => x.toLowerCase() !== clean.toLowerCase())].slice(0, 12));
  }

  const activeLibrarySongs = useMemo(() => songs.filter(s => !s.deleted_at), [songs]);

  const trimmed = query.trim();
  const qLower = trimmed.toLowerCase();

  // Personal & Global matches (instant)
  const personalMatches = useMemo(() => {
    if (!qLower) return [];
    return activeLibrarySongs.filter(s => {
      if (typeFilter === 'playlists') return false;
      if (typeFilter === 'artists') {
        return String(s.artist || '').toLowerCase().includes(qLower);
      }
      return [s.title, s.artist, s.album, s.filename, s.notes]
        .some(v => String(v || '').toLowerCase().includes(qLower));
    }).map(s => ({ ...s, source: 'personal' }));
  }, [activeLibrarySongs, qLower, typeFilter]);

  const globalMatches = useMemo(() => {
    if (!qLower) return [];
    return publicSongs.filter(s => {
      if (typeFilter === 'playlists') return false;
      if (typeFilter === 'artists') {
        return String(s.artist || '').toLowerCase().includes(qLower);
      }
      return [s.title, s.artist, s.album, s.filename]
        .some(v => String(v || '').toLowerCase().includes(qLower));
    }).map(s => ({ ...s, _isPublic: true, source: 'global' }));
  }, [publicSongs, qLower, typeFilter]);

  // Suggestions derived from library artists/albums/titles + search history
  const suggestions = useMemo(() => {
    if (!suggestionsOpen) return [];
    const pool = new Map();
    if (!qLower) {
      searchHistory.forEach(h => pool.set(h.toLowerCase(), { label: h, kind: 'Recent' }));
    } else {
      searchHistory
        .filter(h => h.toLowerCase().includes(qLower))
        .forEach(h => pool.set(h.toLowerCase(), { label: h, kind: 'Recent' }));

      for (const s of [...activeLibrarySongs, ...publicSongs]) {
        if (pool.size >= 8) break;
        if (s.artist && s.artist.toLowerCase().includes(qLower)) {
          pool.set(`artist:${s.artist.toLowerCase()}`, { label: s.artist, kind: 'Artist' });
        }
        if (s.album && s.album.toLowerCase().includes(qLower)) {
          pool.set(`album:${s.album.toLowerCase()}`, { label: s.album, kind: 'Album' });
        }
        if (s.title && s.title.toLowerCase().includes(qLower)) {
          pool.set(`title:${s.title.toLowerCase()}`, { label: s.title, kind: 'Song' });
        }
      }
    }
    return [...pool.values()].slice(0, 8);
  }, [suggestionsOpen, qLower, searchHistory, activeLibrarySongs, publicSongs]);

  async function fetchAudiusSearch(term) {
    const clean = term.trim();
    if (clean.length < 2) {
      setAudiusResults([]);
      setAudiusError('');
      return;
    }
    const cacheKey = clean.toLowerCase();
    if (audiusCacheRef.current.has(cacheKey)) {
      setAudiusResults(audiusCacheRef.current.get(cacheKey));
      setAudiusError('');
      return;
    }
    const reqId = ++audiusReqIdRef.current;
    setAudiusLoading(true);
    setAudiusError('');
    try {
      const bases = ['https://discoveryprovider.audius.co/v1', 'https://api.audius.co/v1'];
      let tracks = null;
      let lastErr = null;
      for (const base of bases) {
        try {
          const res = await fetch(`${base}/tracks/search?query=${encodeURIComponent(clean)}&limit=16&app_name=isai_mazhai`);
          if (!res.ok) throw new Error(`Audius returned ${res.status}`);
          const json = await res.json();
          if (!Array.isArray(json.data)) throw new Error('Unexpected Audius response');
          tracks = json.data.map(t => ({
            id: `online-audius-${t.id}`,
            audiusId: t.id,
            source: 'audius',
            _isOnline: true,
            _source: 'Audius',
            _audiusBase: base,
            title: decode(t.title) || 'Untitled track',
            artist: decode(t.user?.name) || 'Audius artist',
            album: t.genre || null,
            artwork: t.artwork?.['480x480'] || t.artwork?.['150x150'] || '',
            duration: Number(t.duration) || 0,
            filename: `${decode(t.title) || 'audius-track'}.mp3`,
            storage_path: `${base}/tracks/${encodeURIComponent(t.id)}/stream?app_name=isai_mazhai`
          }));
          break;
        } catch (err) {
          lastErr = err;
        }
      }
      if (reqId !== audiusReqIdRef.current) return;
      if (!tracks) throw lastErr || new Error('Audius search unavailable.');
      audiusCacheRef.current.set(cacheKey, tracks);
      setAudiusResults(tracks);
    } catch (err) {
      if (reqId === audiusReqIdRef.current) {
        setAudiusError(err?.message || 'Audius search failed.');
      }
    } finally {
      if (reqId === audiusReqIdRef.current) setAudiusLoading(false);
    }
  }

  async function fetchYouTubeSearch(term) {
    const clean = term.trim();
    if (!clean || !supabase) return;
    const cacheKey = clean.toLowerCase();
    if (ytCacheRef.current.has(cacheKey)) {
      const cached = ytCacheRef.current.get(cacheKey);
      setYtSongs(cached.videos);
      setYtPlaylists(cached.playlists);
      setYtError('');
      return;
    }
    const reqId = ++ytReqIdRef.current;
    setYtLoading(true);
    setYtError('');
    try {
      const [vidRes, listRes] = await Promise.all([
        supabase.functions.invoke('youtube-search', {
          body: { query: clean, maxResults: 16, type: 'video' }
        }),
        supabase.functions.invoke('youtube-search', {
          body: { query: clean, maxResults: 10, type: 'playlist' }
        })
      ]);
      if (reqId !== ytReqIdRef.current) return;
      const videos = Array.isArray(vidRes.data?.videos)
        ? vidRes.data.videos.filter(v => v.videoId && !isShortVideo(v)).map(v => ({
            id: `online-youtube-${v.videoId}`,
            youtubeId: v.videoId,
            isPlaylist: false,
            source: 'youtube',
            _isOnline: true,
            _source: 'YouTube',
            title: decode(v.title) || 'Untitled video',
            artist: decode(v.channelTitle) || 'YouTube',
            artwork: v.thumbnail || '',
            duration: Number(v.durationSeconds) || 0
          }))
        : [];
      const playlists = Array.isArray(listRes.data?.playlists)
        ? listRes.data.playlists.map(p => ({
            id: `online-youtube-list-${p.playlistId}`,
            youtubeId: p.playlistId,
            isPlaylist: true,
            source: 'youtube',
            _isOnline: true,
            _source: 'YouTube Playlist',
            title: decode(p.title) || 'Untitled playlist',
            artist: decode(p.channelTitle) || 'YouTube',
            artwork: p.thumbnail || '',
            duration: 0
          }))
        : [];
      if (vidRes.error && listRes.error) {
        throw new Error(vidRes.error.message || 'YouTube search failed.');
      }
      ytCacheRef.current.set(cacheKey, { videos, playlists });
      setYtSongs(videos);
      setYtPlaylists(playlists);
    } catch (err) {
      if (reqId === ytReqIdRef.current) {
        setYtError(err?.message || 'YouTube search unavailable.');
      }
    } finally {
      if (reqId === ytReqIdRef.current) setYtLoading(false);
    }
  }

  // Debounced Audius search on typing (does NOT hit YouTube per keystroke)
  useEffect(() => {
    if (!trimmed) {
      setAudiusResults([]);
      setYtSongs([]);
      setYtPlaylists([]);
      setHasSearchedOnline(false);
      return;
    }
    if (sourceFilter !== 'all' && sourceFilter !== 'audius') return;
    const timer = setTimeout(() => {
      fetchAudiusSearch(trimmed);
    }, 450);
    return () => clearTimeout(timer);
  }, [trimmed, sourceFilter]);

  function runOnlineSearch(customQuery, skipHistory = false) {
    const term = (typeof customQuery === 'string' ? customQuery : query).trim();
    if (!term) return;
    if (!skipHistory) pushSearchHistory(term);
    setSuggestionsOpen(false);
    setHasSearchedOnline(true);
    if (sourceFilter === 'all' || sourceFilter === 'audius') {
      fetchAudiusSearch(term);
    }
    if (sourceFilter === 'all' || sourceFilter === 'youtube') {
      fetchYouTubeSearch(term);
    }
  }

  function handleKeyDown(e) {
    if (e.key === 'Escape') {
      setSuggestionsOpen(false);
      setActiveSuggestionIdx(-1);
      return;
    }
    if (e.key === 'ArrowDown' && suggestions.length > 0) {
      e.preventDefault();
      setSuggestionsOpen(true);
      setActiveSuggestionIdx(idx => (idx + 1) % suggestions.length);
      return;
    }
    if (e.key === 'ArrowUp' && suggestions.length > 0) {
      e.preventDefault();
      setActiveSuggestionIdx(idx => (idx <= 0 ? suggestions.length - 1 : idx - 1));
      return;
    }
    if (e.key === 'Enter') {
      e.preventDefault();
      if (suggestionsOpen && activeSuggestionIdx >= 0 && suggestions[activeSuggestionIdx]) {
        const chosen = suggestions[activeSuggestionIdx].label;
        setQuery(chosen);
        runOnlineSearch(chosen);
      } else {
        runOnlineSearch(query);
      }
    }
  }

  const filteredAudius = useMemo(() => {
    if (typeFilter === 'playlists') return [];
    if (typeFilter === 'artists' && qLower) {
      return audiusResults.filter(t => String(t.artist || '').toLowerCase().includes(qLower));
    }
    return audiusResults;
  }, [audiusResults, typeFilter, qLower]);

  const filteredYtSongs = useMemo(() => {
    if (typeFilter === 'playlists') return [];
    if (typeFilter === 'artists' && qLower) {
      return ytSongs.filter(t => String(t.artist || '').toLowerCase().includes(qLower));
    }
    return ytSongs;
  }, [ytSongs, typeFilter, qLower]);

  const filteredYtPlaylists = useMemo(() => {
    if (typeFilter === 'songs' || typeFilter === 'artists') return [];
    return ytPlaylists;
  }, [ytPlaylists, typeFilter]);

  const showPersonal = sourceFilter === 'all' || sourceFilter === 'personal';
  const showGlobal = sourceFilter === 'all' || sourceFilter === 'global';
  const showAudius = sourceFilter === 'all' || sourceFilter === 'audius';
  const showYouTube = sourceFilter === 'all' || sourceFilter === 'youtube';

  const totalVisible =
    (showPersonal ? personalMatches.length : 0) +
    (showGlobal ? globalMatches.length : 0) +
    (showAudius ? filteredAudius.length : 0) +
    (showYouTube ? filteredYtSongs.length + filteredYtPlaylists.length : 0);

  function renderResultRow(item, keyPrefix) {
    const active = current?.id === item.id;
    const cleaned = cleanTrackTitle(item.title || item.filename, item.artist || '');
    return (
      <div
        key={`${keyPrefix}-${item.id}`}
        className={`im-search-row ${active ? 'is-active' : ''}`}
        onContextMenu={e => onOpenContextMenu?.(e, 'song', item)}
      >
        <button
          type="button"
          className="im-search-play"
          onClick={() => onPlaySong(item)}
          title={active && playing ? 'Pause' : 'Play'}
          aria-label={active && playing ? `Pause ${cleaned.title}` : `Play ${cleaned.title}`}
        >
          <TrackArtwork track={{ ...item, title: cleaned.title }} size={44} />
          <span className="im-search-play-overlay">
            {active && playing ? <Pause size={16} /> : <Play size={16} />}
          </span>
        </button>
        <div className="im-search-meta">
          <b title={item.title || item.filename}>{cleaned.title}</b>
          <small>
            <span className={`im-source-pill is-${item.source}`}>
              {item.isPlaylist ? 'YouTube Playlist' : item._source || item.source}
            </span>{' '}
            {cleaned.artist || 'Unknown artist'}
            {item.duration > 0 ? ` \u00b7 ${formatDuration(item.duration)}` : ''}
          </small>
        </div>
        <div className="im-search-row-actions">
          <button type="button" className="im-q-btn" onClick={() => onPlayNext(item)} title="Play Next">Next</button>
          <button type="button" className="im-q-btn" onClick={() => onAddToQueue(item)} title="Add to Queue">+ Queue</button>
          <button
            type="button"
            className="iconbtn"
            onClick={e => onOpenContextMenu?.(e, 'song', item)}
            title="More options"
            aria-label="More options"
          >
            <MoreHorizontal size={17} />
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="im-global-search im-page-enter">
      <div className="im-search-header">
        <p className="eyebrow">UNIFIED DISCOVERY</p>
        <h1>Global Search</h1>
        <p className="im-home-sub">Search your Personal Library, Global Music, Audius, and YouTube in one place.</p>
      </div>

      <div className="im-search-box-wrap">
        <div className="im-global-searchbar">
          <Search size={18} />
          <input
            ref={inputRef}
            value={query}
            onFocus={() => setSuggestionsOpen(true)}
            onBlur={() => setTimeout(() => setSuggestionsOpen(false), 160)}
            onChange={e => {
              setQuery(e.target.value);
              setSuggestionsOpen(true);
              setActiveSuggestionIdx(-1);
            }}
            onKeyDown={handleKeyDown}
            placeholder="Search songs, artists, albums, or YouTube playlists (Enter for YouTube)..."
            aria-label="Global search input"
          />
          {query && (
            <button
              type="button"
              className="im-search-clear"
              onClick={() => {
                setQuery('');
                setAudiusResults([]);
                setYtSongs([]);
                setYtPlaylists([]);
                setHasSearchedOnline(false);
                inputRef.current?.focus();
              }}
              title="Clear search"
              aria-label="Clear search"
            >
              <X size={16} />
            </button>
          )}
          <button type="button" className="primary im-search-submit" onClick={() => runOnlineSearch(query)}>
            Search
          </button>
        </div>

        {suggestionsOpen && suggestions.length > 0 && (
          <div className="im-search-suggestions" role="listbox" aria-label="Search suggestions">
            {suggestions.map((sug, idx) => (
              <button
                type="button"
                key={`${sug.kind}-${sug.label}`}
                role="option"
                aria-selected={idx === activeSuggestionIdx}
                className={`im-suggestion-item ${idx === activeSuggestionIdx ? 'is-active' : ''}`}
                onMouseDown={e => {
                  e.preventDefault();
                  setQuery(sug.label);
                  runOnlineSearch(sug.label);
                }}
              >
                <span className="im-sug-kind">{sug.kind}</span>
                <span>{sug.label}</span>
              </button>
            ))}
          </div>
        )}
      </div>

      <div className="im-search-filters">
        <div className="im-filter-group" role="tablist" aria-label="Source filters">
          {[
            ['all', 'All Sources'],
            ['personal', 'Personal'],
            ['global', 'Global'],
            ['audius', 'Audius'],
            ['youtube', 'YouTube']
          ].map(([val, label]) => (
            <button
              type="button"
              key={val}
              role="tab"
              aria-selected={sourceFilter === val}
              className={sourceFilter === val ? 'active' : ''}
              onClick={() => {
                onSourceFilterChange(val);
                if (val === 'youtube' && trimmed && !ytSongs.length && !ytPlaylists.length) {
                  fetchYouTubeSearch(trimmed);
                  setHasSearchedOnline(true);
                }
              }}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="im-filter-group" role="tablist" aria-label="Type filters">
          {[
            ['all', 'All Types'],
            ['songs', 'Songs'],
            ['playlists', 'Playlists'],
            ['artists', 'Artists']
          ].map(([val, label]) => (
            <button
              type="button"
              key={val}
              role="tab"
              aria-selected={typeFilter === val}
              className={typeFilter === val ? 'active' : ''}
              onClick={() => setTypeFilter(val)}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {!trimmed && (
        <div className="im-search-idle">
          {searchHistory.length > 0 && (
            <section className="im-home-section">
              <div className="im-section-head">
                <h2><Clock size={17} /> Recent Searches</h2>
                <button type="button" className="im-link-btn" onClick={() => setSearchHistory([])}>
                  Clear history
                </button>
              </div>
              <div className="im-history-chips">
                {searchHistory.map(term => (
                  <button
                    type="button"
                    key={term}
                    className="im-history-chip"
                    onClick={() => {
                      setQuery(term);
                      runOnlineSearch(term);
                    }}
                  >
                    <Clock size={13} /> {term}
                  </button>
                ))}
              </div>
            </section>
          )}
          <EmptyState
            icon={<Sparkles size={32} />}
            title="Search everything in one place"
            description="Type to filter your Personal Library, Global Music, and Audius automatically, or press Enter to include YouTube Songs & Playlists."
          />
        </div>
      )}

      {trimmed && (
        <div className="im-search-results-stack">
          {showPersonal && personalMatches.length > 0 && (
            <section className="im-search-group">
              <h3>Personal Library ({personalMatches.length})</h3>
              <div className="im-search-list">{personalMatches.map(item => renderResultRow(item, 'p'))}</div>
            </section>
          )}

          {showGlobal && globalMatches.length > 0 && (
            <section className="im-search-group">
              <h3>Global Library ({globalMatches.length})</h3>
              <div className="im-search-list">{globalMatches.map(item => renderResultRow(item, 'g'))}</div>
            </section>
          )}

          {showAudius && (
            <section className="im-search-group">
              <h3>Audius ({filteredAudius.length})</h3>
              {audiusLoading ? (
                <SkeletonRows count={3} />
              ) : audiusError ? (
                <p className="im-search-err">{audiusError}</p>
              ) : filteredAudius.length > 0 ? (
                <div className="im-search-list">{filteredAudius.map(item => renderResultRow(item, 'a'))}</div>
              ) : null}
            </section>
          )}

          {showYouTube && (
            <section className="im-search-group">
              <div className="im-section-head">
                <h3>YouTube Songs &amp; Playlists ({filteredYtSongs.length + filteredYtPlaylists.length})</h3>
                {!hasSearchedOnline && !ytLoading && (
                  <button type="button" className="im-link-btn" onClick={() => runOnlineSearch(query)}>
                    Search YouTube for &ldquo;{trimmed}&rdquo;
                  </button>
                )}
              </div>
              {ytLoading ? (
                <SkeletonRows count={3} />
              ) : ytError ? (
                <p className="im-search-err">{ytError}</p>
              ) : (
                <>
                  {filteredYtSongs.length > 0 && (
                    <div className="im-search-list">{filteredYtSongs.map(item => renderResultRow(item, 'ytv'))}</div>
                  )}
                  {filteredYtPlaylists.length > 0 && (
                    <div className="im-search-list" style={{ marginTop: 10 }}>
                      <h4 className="im-subhead"><ListMusic size={15} /> YouTube Playlists ({filteredYtPlaylists.length})</h4>
                      {filteredYtPlaylists.map(item => renderResultRow(item, 'ytp'))}
                    </div>
                  )}
                </>
              )}
            </section>
          )}

          {!audiusLoading && !ytLoading && totalVisible === 0 && (
            <EmptyState
              icon={<Search size={30} />}
              title={`No results for "${trimmed}"`}
              description="Try a different keyword, switch source filters, or press Search to query YouTube."
              actions={[
                {
                  label: 'Clear Search',
                  onClick: () => {
                    setQuery('');
                    setAudiusResults([]);
                    setYtSongs([]);
                    setYtPlaylists([]);
                    setHasSearchedOnline(false);
                  }
                },
                { label: 'Search YouTube', primary: true, onClick: () => runOnlineSearch(trimmed) }
              ]}
            />
          )}
        </div>
      )}
    </div>
  );
}
