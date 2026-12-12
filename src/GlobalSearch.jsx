import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Clock, Globe2, Info, ListMusic, MoreHorizontal, Pause, Play, Search, Sparkles, X } from 'lucide-react';
import { EmptyIllustration, EmptyState, SkeletonRows, TrackArtwork, formatDuration } from './UiKit.jsx';
import { cleanTrackTitle } from './utils/metadata.js';
import {
  LANGUAGE_OPTIONS, PROVIDER_META, dedupeTracks, detectLanguageLabel,
  parseSpotifyInput, searchAllProviders, searchAudiusProvider,
  searchYouTubeProvider
} from './providers/musicProviders.js';

export function getAudiusDownloadEligibility(track) {
  if (!track || typeof track !== 'object') {
    return { eligible: false, reason: 'Track metadata is unavailable.' };
  }
  if (track.is_delete || track.is_available === false) {
    return { eligible: false, reason: 'This track is currently unavailable.' };
  }
  if (track.is_download_gated === true) {
    return { eligible: false, reason: 'Downloading is gated by the artist.' };
  }
  if (track.access && track.access.download === false) {
    return { eligible: false, reason: 'The artist has not enabled downloads for this track.' };
  }
  const hasExplicitFlag = track.is_downloadable === true || track.download?.is_downloadable === true;
  if (!hasExplicitFlag) {
    return { eligible: false, reason: 'Stream-only track. Downloading is not permitted by the artist.' };
  }
  const hasReliableAccess =
    track.access?.download === true ||
    Boolean(track.download?.url) ||
    track.download?.is_downloadable === true;
  if (!hasReliableAccess) {
    return { eligible: false, reason: 'Download permission could not be verified for this track.' };
  }
  return { eligible: true, reason: 'Authorized for download by artist.' };
}

const MODAL_QUICK_CHIPS = [
  'Tamil rain melody',
  'Anirudh hits',
  'Ilaiyaraaja melodies',
  'A.R. Rahman classics'
];

function mapModalSectionToFilters(section) {
  if (section === 'youtube-songs') return { source: 'youtube', type: 'songs' };
  if (section === 'youtube-playlists') return { source: 'youtube', type: 'playlists' };
  if (section === 'spotify') return { source: 'spotify', type: 'all' };
  if (section === 'audius') return { source: 'audius', type: 'all' };
  if (section === 'jamendo') return { source: 'jamendo', type: 'all' };
  if (section === 'itunes') return { source: 'itunes', type: 'all' };
  if (section === 'archive') return { source: 'archive', type: 'all' };
  return { source: 'all', type: 'all' };
}

const SEARCH_HISTORY_KEY = 'im-search-history-v1';

const TRENDING_SEARCHES = [
  'Ilaiyaraaja Classics',
  'A.R. Rahman Tamil',
  'Anirudh Hits',
  'SPB 90s Melodies',
  'Arijit Singh Hindi',
  'Telugu Romantic',
  'English Acoustic Pop',
  'Chill Lo-Fi Beats'
];

const PROVIDER_FILTERS = [
  ['all', 'All Sources'],
  ['youtube', 'YouTube'],
  ['spotify', 'Spotify'],
  ['audius', 'Audius'],
  ['jamendo', 'Jamendo'],
  ['itunes', 'Apple iTunes'],
  ['archive', 'Internet Archive'],
  ['personal', 'Library'],
  ['global', 'Global']
];

export default function GlobalSearch({
  supabase,
  songs = [],
  publicSongs = [],
  current,
  playing,
  initialQuery = '',
  sourceFilter: externalSourceProp = 'all',
  onSourceFilterChange,
  onPlaySong,
  onPlayNext,
  onAddToQueue,
  onOpenContextMenu,
  modalMode = false,
  externalSection = 'all',
  smartQueue = [],
  audiusActions = null
}) {
  const modalMap = modalMode ? mapModalSectionToFilters(externalSection) : null;
  const sourceFilter = modalMode ? modalMap.source : externalSourceProp;
  const [query, setQuery] = useState(initialQuery);
  const [languageFilter, setLanguageFilter] = useState('all');
  const [typeFilter, setTypeFilter] = useState(modalMode ? modalMap.type : 'all');
  const [openRowMenuId, setOpenRowMenuId] = useState(null);
  const [suggestionsOpen, setSuggestionsOpen] = useState(false);
  const [activeSuggestionIdx, setActiveSuggestionIdx] = useState(-1);
  const [searchHistory, setSearchHistory] = useState(() => {
    try {
      const parsed = JSON.parse(localStorage.getItem(SEARCH_HISTORY_KEY) || '[]');
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  });

  const [audiusLiveResults, setAudiusLiveResults] = useState([]);
  const [audiusLoading, setAudiusLoading] = useState(false);
  const [onlineLoading, setOnlineLoading] = useState(false);
  const [onlineResults, setOnlineResults] = useState([]);
  const [ytPlaylists, setYtPlaylists] = useState([]);
  const [providerWarnings, setProviderWarnings] = useState([]);
  const [hasSearchedOnline, setHasSearchedOnline] = useState(false);

  const inputRef = useRef(null);
  const debounceRef = useRef(null);
  const audiusCacheRef = useRef(new Map());
  const multiCacheRef = useRef(new Map());
  const audiusReqRef = useRef(0);
  const onlineReqRef = useRef(0);

  useEffect(() => {
    if (!openRowMenuId) return;
    const close = () => setOpenRowMenuId(null);
    window.addEventListener('click', close);
    return () => window.removeEventListener('click', close);
  }, [openRowMenuId]);

  useEffect(() => {
    if (!modalMode) return;
    const mapped = mapModalSectionToFilters(externalSection);
    setTypeFilter(mapped.type);
    if (trimmed.length >= 2) {
      runMultiProviderSearch(trimmed, languageFilter, mapped.source);
    }
  }, [modalMode, externalSection]);

  useEffect(() => {
    if (initialQuery) {
      setQuery(initialQuery);
    }
  }, [initialQuery]);

  useEffect(() => {
    try {
      localStorage.setItem(SEARCH_HISTORY_KEY, JSON.stringify(searchHistory.slice(0, 12)));
    } catch {
      // Ignore storage errors
    }
  }, [searchHistory]);

  const activeLibrarySongs = useMemo(() => songs.filter(s => !s.deleted_at), [songs]);
  const trimmed = query.trim();
  const qLower = trimmed.toLowerCase();

  const matchesLanguage = (item) => {
    if (languageFilter === 'all') return true;
    const targetLang = LANGUAGE_OPTIONS.find(l => l.value === languageFilter)?.label || '';
    if (!targetLang) return true;
    const itemLang = String(item.language || detectLanguageLabel(`${item.title} ${item.artist} ${item.album}`, 'all'));
    if (itemLang.toLowerCase() === targetLang.toLowerCase()) return true;
    return `${item.title || ''} ${item.artist || ''} ${item.album || ''}`.toLowerCase().includes(targetLang.toLowerCase());
  };

  const personalMatches = useMemo(() => {
    if (!qLower) return [];
    return activeLibrarySongs
      .filter(s => `${s.title || ''} ${s.artist || ''} ${s.album || ''} ${s.filename || ''}`.toLowerCase().includes(qLower))
      .map(s => ({
        ...s,
        source: 'personal',
        _source: 'Library',
        language: detectLanguageLabel(`${s.title} ${s.artist} ${s.album}`, 'all'),
        availability: PROVIDER_META.personal.availability
      }))
      .filter(matchesLanguage)
      .slice(0, 24);
  }, [activeLibrarySongs, qLower, languageFilter]);

  const globalMatches = useMemo(() => {
    if (!qLower) return [];
    return publicSongs
      .filter(s => `${s.title || ''} ${s.artist || ''} ${s.album || ''} ${s.filename || ''}`.toLowerCase().includes(qLower))
      .map(s => ({
        ...s,
        _isPublic: true,
        source: 'global',
        _source: 'Global',
        language: detectLanguageLabel(`${s.title} ${s.artist} ${s.album}`, 'all'),
        availability: PROVIDER_META.global.availability
      }))
      .filter(matchesLanguage)
      .slice(0, 24);
  }, [publicSongs, qLower, languageFilter]);

  const suggestions = useMemo(() => {
    if (!suggestionsOpen) return [];
    const pool = new Map();
    searchHistory.forEach(term => {
      if (!qLower || term.toLowerCase().includes(qLower)) {
        pool.set(`hist:${term.toLowerCase()}`, { label: term, kind: 'Recent' });
      }
    });
    if (qLower.length >= 1) {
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

  async function fetchAudiusQuick(term, lang = languageFilter) {
    const clean = term.trim();
    if (clean.length < 2 || parseSpotifyInput(clean)) {
      setAudiusLiveResults([]);
      return;
    }
    const cacheKey = `${clean.toLowerCase()}::${lang}`;
    if (audiusCacheRef.current.has(cacheKey)) {
      setAudiusLiveResults(audiusCacheRef.current.get(cacheKey));
      return;
    }
    const reqId = ++audiusReqRef.current;
    setAudiusLoading(true);
    try {
      const res = await searchAudiusProvider({ query: clean, language: lang });
      if (reqId !== audiusReqRef.current) return;
      audiusCacheRef.current.set(cacheKey, res.items || []);
      setAudiusLiveResults(res.items || []);
    } catch {
      // Ignore quiet debounce error; explicit search logs details
    } finally {
      if (reqId === audiusReqRef.current) setAudiusLoading(false);
    }
  }

  async function runMultiProviderSearch(term, langArg = languageFilter, providerArg = sourceFilter) {
    const clean = term.trim();
    if (!clean) return;

    setSuggestionsOpen(false);
    setHasSearchedOnline(true);
    setSearchHistory(prev => [clean, ...prev.filter(t => t.toLowerCase() !== clean.toLowerCase())].slice(0, 12));

    if (providerArg === 'personal' || providerArg === 'global') return;

    const targetProvider = ['youtube', 'spotify', 'audius', 'jamendo', 'itunes', 'archive'].includes(providerArg)
      ? providerArg
      : 'all';

    const cacheKey = `${clean.toLowerCase()}::${langArg}::${targetProvider}`;
    if (multiCacheRef.current.has(cacheKey)) {
      const cached = multiCacheRef.current.get(cacheKey);
      setOnlineResults(cached.results);
      setYtPlaylists(cached.playlists);
      setProviderWarnings(cached.warnings);
      return;
    }

    const reqId = ++onlineReqRef.current;
    setOnlineLoading(true);
    setProviderWarnings([]);

    try {
      const wantPlaylists = targetProvider === 'all' || targetProvider === 'youtube';
      const [multiRes, playlistRes] = await Promise.allSettled([
        searchAllProviders({ query: clean, language: langArg, provider: targetProvider, supabase }),
        wantPlaylists
          ? searchYouTubeProvider({ query: clean, language: langArg, type: 'playlist', supabase })
          : Promise.resolve({ playlists: [] })
      ]);

      if (reqId !== onlineReqRef.current) return;

      const results = multiRes.status === 'fulfilled' ? (multiRes.value.results || []) : [];
      const warnings = multiRes.status === 'fulfilled' ? (multiRes.value.warnings || []) : [];
      const playlists = playlistRes.status === 'fulfilled' ? (playlistRes.value.playlists || []) : [];

      multiCacheRef.current.set(cacheKey, { results, playlists, warnings });
      setOnlineResults(results);
      setYtPlaylists(playlists);
      setProviderWarnings(warnings);
    } finally {
      if (reqId === onlineReqRef.current) setOnlineLoading(false);
    }
  }

  useEffect(() => {
    clearTimeout(debounceRef.current);
    if (trimmed.length < 2) {
      setAudiusLiveResults([]);
      if (!trimmed) {
        setOnlineResults([]);
        setYtPlaylists([]);
        setProviderWarnings([]);
        setHasSearchedOnline(false);
      }
      return;
    }
    debounceRef.current = setTimeout(() => {
      if (!hasSearchedOnline) fetchAudiusQuick(trimmed, languageFilter);
    }, 450);
    return () => clearTimeout(debounceRef.current);
  }, [trimmed, languageFilter, hasSearchedOnline]);

  useEffect(() => {
    if (initialQuery && initialQuery.trim().length >= 2) {
      runMultiProviderSearch(initialQuery, languageFilter, sourceFilter);
    }
  }, [initialQuery]);

  function handleKeyDown(e) {
    if (e.key === 'Escape') {
      setSuggestionsOpen(false);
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
        runMultiProviderSearch(chosen);
      } else {
        runMultiProviderSearch(query);
      }
    }
  }

  const combinedResults = useMemo(() => {
    const external = hasSearchedOnline ? onlineResults : audiusLiveResults;
    const rawList = [
      ...(!modalMode && (sourceFilter === 'all' || sourceFilter === 'personal') ? personalMatches : []),
      ...(!modalMode && (sourceFilter === 'all' || sourceFilter === 'global') ? globalMatches : []),
      ...external.filter(it => sourceFilter === 'all' || it.source === sourceFilter)
    ];

    if (modalMode && externalSection === 'youtube-playlists') {
      return [];
    }

    const filtered = rawList.filter(it => {
      if (typeFilter === 'playlists') return Boolean(it.isPlaylist);
      if (typeFilter === 'songs') return !it.isPlaylist;
      if (typeFilter === 'artists' && qLower) {
        return String(it.artist || '').toLowerCase().includes(qLower);
      }
      return true;
    });

    return dedupeTracks(filtered);
  }, [hasSearchedOnline, onlineResults, audiusLiveResults, personalMatches, globalMatches, sourceFilter, typeFilter, qLower]);

  const groupedByProvider = useMemo(() => {
    const order = ['personal', 'global', 'youtube', 'spotify', 'audius', 'jamendo', 'itunes', 'archive'];
    const map = new Map();
    order.forEach(k => map.set(k, []));
    combinedResults.forEach(item => {
      const src = item.source || 'personal';
      if (!map.has(src)) map.set(src, []);
      map.get(src).push(item);
    });
    return [...map.entries()].filter(([, arr]) => arr.length > 0);
  }, [combinedResults]);

  const filteredYtPlaylists = useMemo(() => {
    if (typeFilter === 'songs' || typeFilter === 'artists') return [];
    if (sourceFilter !== 'all' && sourceFilter !== 'youtube') return [];
    return ytPlaylists;
  }, [ytPlaylists, typeFilter, sourceFilter]);

  function renderResultRow(item, keyPrefix) {
    const active = current?.id === item.id;
    const cleaned = cleanTrackTitle(item.title || item.filename, item.artist || '', item.album || '');
    const metaLabel = PROVIDER_META[item.source]?.label || item._source || item.source;
    const queued = smartQueue.some(q => q.id === item.id);
    const rawAudius = item._rawAudius || item;
    const audiusElig = item.source === 'audius' ? getAudiusDownloadEligibility(rawAudius) : null;
    const isSaved = audiusActions?.isSaved?.(rawAudius) || false;
    const isSaving = audiusActions?.isSaving?.(rawAudius) || false;

    return (
      <div
        key={`${keyPrefix}-${item.id}`}
        className={`im-search-row ${active ? 'is-active' : ''}`}
        onContextMenu={e => onOpenContextMenu?.(e, 'song', item)}
      >
        <button
          type="button"
          className="im-search-art-btn"
          onClick={() => onPlaySong?.(item)}
          title={active && playing ? 'Pause' : 'Play'}
          aria-label={active && playing ? `Pause ${cleaned.title}` : `Play ${cleaned.title}`}
        >
          <TrackArtwork track={{ ...item, title: cleaned.title }} size={56} className="im-search-thumb" />
        </button>

        <div className="im-search-meta" onClick={() => onPlaySong?.(item)} role="button" tabIndex={0} onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onPlaySong?.(item); } }}>
          <b className="im-clamp-2" title={item.title || item.filename}>{cleaned.title}</b>
          <small>
            {cleaned.artist ? <span>{cleaned.artist} &middot; </span> : null}
            <span className={`im-source-pill is-${item.source}`}>
              {item.isPlaylist ? 'YouTube Playlist' : metaLabel}
            </span>
            {queued ? ' \u00b7 Queued' : ''}
            {item.availability ? ` \u00b7 ${item.availability}` : ''}
          </small>
        </div>

        <span className="im-search-duration">
          {item.duration > 0 ? formatDuration(item.duration) : '\u2014'}
        </span>

        <button
          type="button"
          className={`im-search-primary-play ${active && playing ? 'is-playing' : ''}`}
          onClick={() => onPlaySong?.(item)}
          title={active && playing ? 'Pause' : 'Play'}
          aria-label={active && playing ? `Pause ${cleaned.title}` : `Play ${cleaned.title}`}
        >
          {active && playing ? <Pause size={17} /> : <Play size={17} />}
        </button>

        <div className="im-search-menu-wrap" onClick={e => e.stopPropagation()}>
          <button
            type="button"
            className="iconbtn im-search-more-btn"
            onClick={e => {
              e.stopPropagation();
              if (onOpenContextMenu) {
                const targetItem = (item.source === 'audius' && audiusElig?.eligible && audiusActions?.onSave)
                  ? { ...item, _onSaveAudius: () => audiusActions.onSave(item), _isSavedAudius: isSaved, _isSavingAudius: isSaving }
                  : item;
                onOpenContextMenu(e, 'song', targetItem);
                return;
              }
              setOpenRowMenuId(id => (id === `${keyPrefix}-${item.id}` ? null : `${keyPrefix}-${item.id}`));
            }}
            title="More options"
            aria-label={`More options for ${cleaned.title}`}
            aria-expanded={openRowMenuId === `${keyPrefix}-${item.id}`}
          >
            <MoreHorizontal size={18} />
          </button>
          {openRowMenuId === `${keyPrefix}-${item.id}` && (
            <div className="im-search-row-menu im-glass" role="menu">
              <button type="button" role="menuitem" onClick={() => { setOpenRowMenuId(null); onPlayNext?.(item); }}>
                Play Next
              </button>
              <button type="button" role="menuitem" onClick={() => { setOpenRowMenuId(null); onAddToQueue?.(item); }}>
                Add to Queue
              </button>
              {item.source === 'audius' && audiusElig?.eligible && audiusActions?.onSave && (
                <button
                  type="button"
                  role="menuitem"
                  disabled={isSaved || isSaving}
                  onClick={() => { setOpenRowMenuId(null); audiusActions.onSave(item); }}
                >
                  {isSaved ? 'Saved to Library' : isSaving ? 'Saving...' : 'Save to Cloud Library'}
                </button>
              )}
              {onOpenContextMenu && (
                <button type="button" role="menuitem" onClick={e => { setOpenRowMenuId(null); onOpenContextMenu(e, 'song', item); }}>
                  More Actions
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className={`im-global-search ${modalMode ? 'is-modal-embedded' : 'im-page-enter'}`}>
      {!modalMode && (
        <div className="im-search-header">
          <p className="eyebrow">MULTI-SOURCE DISCOVERY</p>
          <h1>Global Search</h1>
          <p className="im-home-sub">
            Search Library, Global Music, YouTube, Spotify Embeds, Audius, Jamendo, Apple iTunes &amp; Internet Archive concurrently.
          </p>
        </div>
      )}

      <div className={`im-search-box-wrap ${modalMode ? 'is-modal-row' : ''}`}>
        <div className="im-global-searchbar">
          <Search size={18} />
          <input
            ref={inputRef}
            value={query}
            onFocus={() => !modalMode && setSuggestionsOpen(true)}
            onBlur={() => setTimeout(() => setSuggestionsOpen(false), 160)}
            onChange={e => {
              setQuery(e.target.value);
              setHasSearchedOnline(false);
              if (!modalMode) setSuggestionsOpen(true);
              setActiveSuggestionIdx(-1);
            }}
            onKeyDown={handleKeyDown}
            placeholder={
              sourceFilter === 'spotify'
                ? 'Search or paste Spotify link...'
                : 'Search songs, artists or albums...'
            }
            aria-label="Global search input"
          />
          {query && (
            <button
              type="button"
              className="im-search-clear"
              onClick={() => {
                setQuery('');
                setAudiusLiveResults([]);
                setOnlineResults([]);
                setYtPlaylists([]);
                setProviderWarnings([]);
                setHasSearchedOnline(false);
                inputRef.current?.focus();
              }}
              title="Clear search"
              aria-label="Clear search"
            >
              <X size={16} />
            </button>
          )}
          <button
            type="button"
            className="primary im-search-submit"
            onClick={() => runMultiProviderSearch(query)}
            aria-label={onlineLoading ? 'Searching' : (modalMode ? 'Search' : 'Search All')}
          >
            <Search size={15} className="im-search-submit-ico" aria-hidden="true" />
            <span className="im-search-submit-text">
              {onlineLoading ? 'Searching...' : (modalMode ? 'Search' : 'Search All')}
            </span>
          </button>
        </div>

        {modalMode && (
          <select
            className="im-online-lang-select"
            aria-label="Filter language"
            value={languageFilter}
            onChange={e => {
              const nextLang = e.target.value;
              setLanguageFilter(nextLang);
              if (trimmed) runMultiProviderSearch(trimmed, nextLang, sourceFilter);
            }}
          >
            {LANGUAGE_OPTIONS.map(l => (
              <option key={l.value} value={l.value}>{l.label}</option>
            ))}
          </select>
        )}

        {!modalMode && suggestionsOpen && suggestions.length > 0 && (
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
                  runMultiProviderSearch(sug.label);
                }}
              >
                <span className="im-sug-kind">{sug.kind}</span>
                <span>{sug.label}</span>
              </button>
            ))}
          </div>
        )}
      </div>

      {!modalMode && (
        <div className="im-search-filters">
          <div className="im-filter-row">
            <span className="im-filter-row-label">Sources</span>
            <div className="im-filter-group" role="tablist" aria-label="Provider filters">
              {PROVIDER_FILTERS.map(([val, label]) => (
                <button
                  type="button"
                  key={val}
                  role="tab"
                  aria-selected={sourceFilter === val}
                  className={sourceFilter === val ? 'active' : ''}
                  onClick={() => {
                    onSourceFilterChange?.(val);
                    if (trimmed && !['personal', 'global'].includes(val)) {
                      runMultiProviderSearch(trimmed, languageFilter, val);
                    }
                  }}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div className="im-filter-row">
            <span className="im-filter-row-label"><Globe2 size={12} /> Languages</span>
            <div className="im-filter-group im-lang-group" role="group" aria-label="Language filters">
              {LANGUAGE_OPTIONS.map(lang => (
                <button
                  type="button"
                  key={lang.value}
                  className={languageFilter === lang.value ? 'active' : ''}
                  onClick={() => {
                    setLanguageFilter(lang.value);
                    if (trimmed && hasSearchedOnline) {
                      runMultiProviderSearch(trimmed, lang.value, sourceFilter);
                    }
                  }}
                >
                  {lang.label}
                </button>
              ))}
            </div>
          </div>

          <div className="im-filter-row">
            <span className="im-filter-row-label">Types</span>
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
        </div>
      )}

      {!trimmed && modalMode && (
        <div className="im-online-empty">
          <div className="im-online-empty-inner">
            <EmptyIllustration seed="Online Music" />
            <h3>Discover authorized online music</h3>
            <p>
              Search Tamil, Telugu, Hindi, Malayalam, Kannada &amp; English songs across YouTube, Official Spotify Embeds, Audius, Apple iTunes &amp; Internet Archive.
            </p>
            <div className="im-quick-chips">
              {MODAL_QUICK_CHIPS.map(chip => (
                <button
                  type="button"
                  key={chip}
                  className="im-history-chip"
                  onClick={() => {
                    setQuery(chip);
                    runMultiProviderSearch(chip, languageFilter, sourceFilter);
                  }}
                >
                  <Sparkles size={13} /> {chip}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {!trimmed && !modalMode && (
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
                      runMultiProviderSearch(term);
                    }}
                  >
                    <Clock size={13} /> {term}
                  </button>
                ))}
              </div>
            </section>
          )}
          <section className="im-home-section">
            <div className="im-section-head">
              <h2><Sparkles size={17} /> Trending Searches</h2>
            </div>
            <div className="im-history-chips">
              {TRENDING_SEARCHES.map(term => (
                <button
                  type="button"
                  key={term}
                  className="im-history-chip"
                  onClick={() => {
                    setQuery(term);
                    runMultiProviderSearch(term);
                  }}
                >
                  <Search size={13} /> {term}
                </button>
              ))}
            </div>
          </section>
          <EmptyState
            compact
            icon={<Sparkles size={30} />}
            title="Discover across all music sources"
            description="Search Tamil, Telugu, Hindi, Malayalam, Kannada & English tracks across YouTube, Spotify Embeds, Audius, Jamendo, Apple iTunes & Internet Archive — or paste any open.spotify.com link."
          />
        </div>
      )}

      {trimmed && (
        <div className="im-search-results-stack">
          {providerWarnings.length > 0 && (
            <div className="im-provider-status-row" role="status">
              {providerWarnings.map((w, i) => (
                <span
                  key={`${w.provider}-${i}`}
                  className="im-provider-status-chip"
                  title="This source isn't enabled yet"
                >
                  <Info size={13} /> {w.provider} &ndash; {w.message}
                </span>
              ))}
            </div>
          )}

          {(onlineLoading || audiusLoading) && <SkeletonRows count={4} />}

          {!onlineLoading && groupedByProvider.map(([srcKey, list]) => (
            <section className="im-search-group" key={srcKey}>
              <h3>{PROVIDER_META[srcKey]?.label || srcKey} ({list.length})</h3>
              <div className="im-search-list">{list.map(item => renderResultRow(item, srcKey))}</div>
            </section>
          ))}

          {!onlineLoading && filteredYtPlaylists.length > 0 && (
            <section className="im-search-group">
              <h3><ListMusic size={16} /> YouTube Playlists ({filteredYtPlaylists.length})</h3>
              <div className="im-search-list">{filteredYtPlaylists.map(item => renderResultRow(item, 'ytp'))}</div>
            </section>
          )}

          {!onlineLoading && !audiusLoading && groupedByProvider.length === 0 && filteredYtPlaylists.length === 0 && (
            <EmptyState
              icon={<Search size={30} />}
              title={`No results loaded for "${trimmed}"`}
              description="Press Search All to query YouTube, Apple iTunes, Internet Archive, Audius, Jamendo & Spotify Embeds concurrently."
              actions={[
                { label: 'Search All Providers', primary: true, onClick: () => runMultiProviderSearch(trimmed) }
              ]}
            />
          )}
        </div>
      )}
    </div>
  );
}
