import React, { useEffect, useMemo, useState } from 'react';
import { MoreHorizontal } from 'lucide-react';
import { EmptyState, SkeletonCards, TrackArtwork } from './UiKit.jsx';
import { Tabs } from './components/Primitives.jsx';
import { cleanTrackTitle } from './utils/metadata.js';
import {
  LANGUAGE_OPTIONS,
  PROVIDER_META,
  decodeHtmlEntities,
  parseSpotifyInput,
  resolveSpotifyInput,
  searchAllProviders,
  searchArchiveProvider,
  searchAudiusProvider,
  searchItunesProvider,
  searchJamendoProvider,
  searchSpotifyProvider,
  searchYouTubeProvider
} from './providers/musicProviders.js';

const AUDIO_EXT_BY_MIME = {
  'audio/mpeg': 'mp3',
  'audio/mp3': 'mp3',
  'audio/mp4': 'm4a',
  'audio/x-m4a': 'm4a',
  'audio/aac': 'aac',
  'audio/wav': 'wav',
  'audio/x-wav': 'wav',
  'audio/wave': 'wav',
  'audio/flac': 'flac',
  'audio/x-flac': 'flac',
  'audio/ogg': 'ogg',
  'audio/opus': 'opus'
};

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

const PlayIcon = () => (
  <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
    <path d="M8 5v14l11-7z" fill="currentColor" />
  </svg>
);

const PauseIcon = () => (
  <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
    <rect x="6" y="5" width="4" height="14" rx="1" fill="currentColor" />
    <rect x="14" y="5" width="4" height="14" rx="1" fill="currentColor" />
  </svg>
);

const SearchIcon = () => (
  <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
    <circle cx="11" cy="11" r="6.5" stroke="currentColor" strokeWidth="2" fill="none" />
    <path d="M16 16l4.5 4.5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
  </svg>
);

const SECTION_TABS = [
  { value: 'youtube-songs', label: 'YouTube' },
  { value: 'youtube-playlists', label: 'YT Playlists' },
  { value: 'spotify', label: 'Spotify' },
  { value: 'audius', label: 'Audius' },
  { value: 'jamendo', label: 'Jamendo' },
  { value: 'itunes', label: 'iTunes' },
  { value: 'archive', label: 'Archive' },
  { value: 'all', label: 'All' }
];

export default function OnlineMusic({
  open,
  onClose,
  supabase,
  librarySongs = [],
  currentTrack = null,
  isPlaying = false,
  smartQueue = [],
  onPlayTrack,
  onPauseTrack,
  onPlayNext,
  onAddToQueue,
  onSongSaved
}) {
  const [onlineQuery, setOnlineQuery] = useState('');
  const [activeSection, setActiveSection] = useState('youtube-songs');
  const [language, setLanguage] = useState('all');

  const [resultsBySection, setResultsBySection] = useState({
    'youtube-songs': [],
    'youtube-playlists': [],
    spotify: [],
    audius: [],
    jamendo: [],
    itunes: [],
    archive: [],
    all: []
  });
  const [providerWarnings, setProviderWarnings] = useState([]);
  const [onlineBusy, setOnlineBusy] = useState(false);
  const [onlineError, setOnlineError] = useState('');
  const [playlistUnavailable, setPlaylistUnavailable] = useState(false);
  const [notice, setNotice] = useState('');
  const [savingIds, setSavingIds] = useState([]);
  const [savedIds, setSavedIds] = useState([]);
  const [openMenuId, setOpenMenuId] = useState(null);

  useEffect(() => {
    if (!openMenuId) return;
    const close = () => setOpenMenuId(null);
    window.addEventListener('click', close);
    return () => window.removeEventListener('click', close);
  }, [openMenuId]);

  const savedFingerprintSet = useMemo(() => {
    const set = new Set();
    librarySongs.forEach(s => {
      if (!s.deleted_at && s.fingerprint) set.add(s.fingerprint);
    });
    return set;
  }, [librarySongs]);

  function isTrackAlreadySaved(rawTrack) {
    const tid = rawTrack?.audiusId || rawTrack?.id;
    if (!tid) return false;
    if (savedIds.includes(tid)) return true;
    if (savedFingerprintSet.has(`audius:${tid}`)) return true;
    const normTitle = decodeHtmlEntities(rawTrack.title || '').trim().toLowerCase();
    const normArtist = decodeHtmlEntities(rawTrack.user?.name || rawTrack.artist || '').trim().toLowerCase();
    if (normTitle && normArtist) {
      return librarySongs.some(s =>
        !s.deleted_at &&
        String(s.title || '').trim().toLowerCase() === normTitle &&
        String(s.artist || '').trim().toLowerCase() === normArtist
      );
    }
    return false;
  }

  async function runSearch(sectionArg = activeSection, queryArg = onlineQuery, langArg = language) {
    const term = queryArg.trim();
    if (!term) {
      setOnlineError('Enter a song, movie, singer name, or paste an open.spotify.com URL.');
      return;
    }

    setOpenMenuId(null);
    setOnlineBusy(true);
    setOnlineError('');
    setPlaylistUnavailable(false);
    setProviderWarnings([]);
    setNotice('');

    try {
      // Handle pasted Spotify URLs directly from any tab
      if (parseSpotifyInput(term)) {
        const direct = await resolveSpotifyInput(term);
        if (direct) {
          setResultsBySection(prev => ({ ...prev, spotify: [direct], all: [direct] }));
          setActiveSection('spotify');
          return;
        }
      }

      if (sectionArg === 'youtube-playlists') {
        try {
          const res = await searchYouTubeProvider({ query: term, language: langArg, type: 'playlist', supabase });
          if (res.status === 'ok') {
            setResultsBySection(prev => ({ ...prev, 'youtube-playlists': res.playlists || [] }));
            if (!(res.playlists || []).length) setOnlineError('No YouTube playlists found. Try another search.');
            return;
          }
          if (res.warning) {
            setProviderWarnings([{ provider: 'YouTube Playlists', message: res.warning }]);
          }
        } catch (err) {
          console.warn('[OnlineMusic] Playlist search fallback triggered:', err?.message || err);
        }
        // Fallback to songs cleanly without exposing technical error message
        setPlaylistUnavailable(true);
        const fallback = await searchYouTubeProvider({ query: term, language: langArg, type: 'video', supabase }).catch(() => ({ items: [] }));
        setResultsBySection(prev => ({ ...prev, 'youtube-songs': fallback.items || [] }));
        setActiveSection('youtube-songs');
        return;
      }

      if (sectionArg === 'youtube-songs') {
        const res = await searchYouTubeProvider({ query: term, language: langArg, type: 'video', supabase });
        setResultsBySection(prev => ({ ...prev, 'youtube-songs': res.items || [] }));
        if (res.warning) setProviderWarnings([{ provider: 'YouTube', message: res.warning }]);
        else if (!(res.items || []).length) setOnlineError('No YouTube songs found. Try another search.');
        return;
      }

      if (sectionArg === 'spotify') {
        const res = await searchSpotifyProvider({ query: term, language: langArg, supabase });
        setResultsBySection(prev => ({ ...prev, spotify: res.items || [] }));
        if (res.warning) setProviderWarnings([{ provider: 'Spotify', message: res.warning }]);
        return;
      }

      if (sectionArg === 'audius') {
        const res = await searchAudiusProvider({ query: term, language: langArg });
        setResultsBySection(prev => ({ ...prev, audius: res.items || [] }));
        if (!(res.items || []).length) setOnlineError('No Audius songs found. Try another query.');
        return;
      }

      if (sectionArg === 'jamendo') {
        const res = await searchJamendoProvider({ query: term, language: langArg });
        setResultsBySection(prev => ({ ...prev, jamendo: res.items || [] }));
        if (res.warning) setProviderWarnings([{ provider: 'Jamendo', message: res.warning }]);
        else if (!(res.items || []).length) setOnlineError('No Jamendo tracks found. Try another search.');
        return;
      }

      if (sectionArg === 'itunes') {
        const res = await searchItunesProvider({ query: term, language: langArg });
        setResultsBySection(prev => ({ ...prev, itunes: res.items || [] }));
        if (!(res.items || []).length) setOnlineError('No Apple iTunes previews found.');
        return;
      }

      if (sectionArg === 'archive') {
        const res = await searchArchiveProvider({ query: term, language: langArg });
        setResultsBySection(prev => ({ ...prev, archive: res.items || [] }));
        if (!(res.items || []).length) setOnlineError('No Internet Archive audio items found.');
        return;
      }

      // 'all' multi-provider concurrent search via Promise.allSettled
      const { results, warnings } = await searchAllProviders({
        query: term,
        language: langArg,
        provider: 'all',
        supabase
      });
      setResultsBySection(prev => ({ ...prev, all: results || [] }));
      setProviderWarnings(warnings || []);
      if (!(results || []).length && !(warnings || []).length) {
        setOnlineError('No playable tracks found across enabled providers.');
      }
    } catch (error) {
      console.error('[OnlineMusic] Search error:', error);
      setOnlineError(error?.message || 'Online search failed. Please try again.');
    } finally {
      setOnlineBusy(false);
    }
  }

  function selectSection(section) {
    setOnlineError('');
    setPlaylistUnavailable(false);
    setProviderWarnings([]);
    setNotice('');
    setOpenMenuId(null);
    setActiveSection(section);
    if (onlineQuery.trim() && !(resultsBySection[section] || []).length) {
      runSearch(section, onlineQuery, language);
    }
  }

  async function playNormalizedItem(item) {
    if (!item || !onPlayTrack) return;
    if (currentTrack?.id === item.id && isPlaying) {
      onPauseTrack?.();
      return;
    }
    try {
      setOnlineError('');
      await onPlayTrack(item);
    } catch (error) {
      setOnlineError(error?.message || 'Playback failed for this item.');
    }
  }

  function handleQueueAction(normalized, mode) {
    if (!normalized) return;
    if (mode === 'next') {
      onPlayNext?.(normalized);
      setNotice(`Playing next: ${normalized.title}`);
    } else {
      const alreadyQueued = smartQueue.some(q => q.id === normalized.id);
      onAddToQueue?.(normalized);
      setNotice(alreadyQueued ? `Already in queue: ${normalized.title}` : `Added to queue: ${normalized.title}`);
    }
  }

  async function fetchAuthorizedAudiusDownload(rawTrack) {
    const base = rawTrack._audiusBase || 'https://discoveryprovider.audius.co/v1';
    const candidates = [];
    if (rawTrack.download?.url) {
      candidates.push(rawTrack.download.url);
      if (Array.isArray(rawTrack.download.mirrors)) {
        try {
          const parsed = new URL(rawTrack.download.url);
          rawTrack.download.mirrors.forEach(mirror => {
            candidates.push(`${String(mirror).replace(/\/+$/, '')}${parsed.pathname}${parsed.search}`);
          });
        } catch {}
      }
    }
    candidates.push(`${base}/tracks/${encodeURIComponent(rawTrack.id)}/download?app_name=isai_mazhai`);

    let lastErr = null;
    for (const downloadUrl of candidates) {
      try {
        const res = await fetch(downloadUrl);
        if (res.status === 403 || res.status === 401) {
          throw new Error('Downloading is prohibited by the artist or rights holder.');
        }
        if (!res.ok) {
          lastErr = new Error(`Download failed (${res.status}).`);
          continue;
        }
        const blob = await res.blob();
        if (!blob || blob.size === 0) {
          lastErr = new Error('Downloaded audio file was empty.');
          continue;
        }
        return { blob, contentType: res.headers.get('content-type') || blob.type || 'audio/mpeg' };
      } catch (err) {
        if (/prohibited/i.test(err?.message || '')) throw err;
        lastErr = err;
      }
    }
    throw lastErr || new Error('Could not download this authorized track.');
  }

  async function saveAudius(item) {
    const rawTrack = item?._rawAudius || item;
    const tid = rawTrack?.id;
    if (!tid || savingIds.includes(tid)) return;
    if (!supabase) {
      setOnlineError('Please sign in to save tracks to your cloud library.');
      return;
    }

    const eligibility = getAudiusDownloadEligibility(rawTrack);
    if (!eligibility.eligible) {
      setOnlineError(eligibility.reason);
      return;
    }
    if (isTrackAlreadySaved(rawTrack)) {
      setNotice(`Already in your library: ${decodeHtmlEntities(rawTrack.title) || 'Track'}`);
      return;
    }

    setSavingIds(ids => [...ids, tid]);
    setOnlineError('');
    setNotice('');

    let uploadedPath = null;
    try {
      const { data: userData, error: userErr } = await supabase.auth.getUser();
      if (userErr) throw userErr;
      const uid = userData?.user?.id;
      if (!uid) throw new Error('Please sign in to save songs to your library.');

      const fingerprint = `audius:${tid}`;
      const { data: existingRows, error: dupErr } = await supabase
        .from('songs')
        .select('id')
        .eq('user_id', uid)
        .eq('fingerprint', fingerprint)
        .limit(1);

      if (dupErr) throw dupErr;
      if (existingRows && existingRows.length > 0) {
        setSavedIds(ids => [...ids, tid]);
        setNotice(`Already in your library: ${decodeHtmlEntities(rawTrack.title) || 'Track'}`);
        return;
      }

      const { blob, contentType } = await fetchAuthorizedAudiusDownload(rawTrack);
      const title = decodeHtmlEntities(rawTrack.title) || 'Untitled track';
      const artist = decodeHtmlEntities(rawTrack.user?.name || item.artist) || 'Audius artist';
      const origExtMatch = String(rawTrack.orig_filename || '').match(/\.([a-z0-9]{2,5})$/i);
      const mimeKey = String(contentType || '').split(';')[0].trim().toLowerCase();
      const ext = (origExtMatch && origExtMatch[1].toLowerCase()) || AUDIO_EXT_BY_MIME[mimeKey] || 'mp3';
      const safe = `${artist} - ${title}`
        .replace(/[^a-zA-Z0-9 _.-]/g, '')
        .trim()
        .replace(/\s+/g, '_')
        .slice(0, 90) || `audius_${tid}`;
      const filename = `${safe}.${ext}`;
      const path = `${uid}/${crypto.randomUUID()}-${filename}`;

      const up = await supabase.storage.from('music').upload(path, blob, {
        contentType: contentType || 'audio/mpeg',
        upsert: false
      });
      if (up.error) throw up.error;
      uploadedPath = path;

      const row = {
        id: crypto.randomUUID(),
        user_id: uid,
        title,
        artist,
        album: rawTrack.genre || null,
        filename,
        duration: Math.round(Number(rawTrack.duration) || 0),
        folder_id: null,
        storage_path: path,
        fingerprint,
        favorite: false,
        play_count: 0
      };

      const ins = await supabase.from('songs').insert(row).select().single();
      if (ins.error) {
        await supabase.storage.from('music').remove([path]);
        uploadedPath = null;
        throw ins.error;
      }

      setSavedIds(ids => [...ids, tid]);
      if (onSongSaved) await onSongSaved(ins.data || row, blob);
      window.dispatchEvent(new Event('im-songs-changed'));
      setNotice(`Saved to your cloud library: ${title}`);
    } catch (error) {
      if (uploadedPath) {
        await supabase.storage.from('music').remove([uploadedPath]).catch(() => {});
      }
      setOnlineError('Save failed: ' + (error?.message || error));
    } finally {
      setSavingIds(ids => ids.filter(id => id !== tid));
    }
  }

  if (!open) return null;

  const items = resultsBySection[activeSection] || [];

  return (
    <div className="im-online-overlay" onMouseDown={e => { if (e.target === e.currentTarget) onClose?.(); }}>
      <section className="im-online-page im-glass">
        <header className="im-online-header">
          <div>
            <span className="im-online-kicker">ISAI MAZHAI &middot; MULTI-SOURCE DISCOVER</span>
            <h2>Online Music</h2>
            <p>YouTube, Official Spotify Embeds, Audius, Jamendo, Apple iTunes &amp; Internet Archive.</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close Online Music">&times;</button>
        </header>

        <Tabs
          items={SECTION_TABS}
          value={activeSection}
          onChange={selectSection}
          ariaLabel="Music providers"
        />

        <div className="im-online-searchbar-row">
          <div className="im-online-searchbar">
            <span><SearchIcon /></span>
            <input
              value={onlineQuery}
              onChange={e => setOnlineQuery(e.target.value)}
              onKeyDown={e => { if (e.key === 'Enter') runSearch(activeSection); }}
              placeholder={
                activeSection === 'spotify'
                  ? 'Search or paste any open.spotify.com/track/... URL...'
                  : 'Search Tamil, Telugu, Hindi, Malayalam, Kannada or English songs...'
              }
            />
            <button disabled={onlineBusy} onClick={() => runSearch(activeSection)}>
              {onlineBusy ? 'Searching...' : 'Search'}
            </button>
          </div>
          <select
            className="im-online-lang-select"
            aria-label="Filter language"
            value={language}
            onChange={e => {
              const nextLang = e.target.value;
              setLanguage(nextLang);
              if (onlineQuery.trim()) runSearch(activeSection, onlineQuery, nextLang);
            }}
          >
            {LANGUAGE_OPTIONS.map(l => (
              <option key={l.value} value={l.value}>{l.label}</option>
            ))}
          </select>
        </div>

        {playlistUnavailable && (
          <div className="im-online-fallback-banner" role="status">
            <span>Playlist search is temporarily unavailable &mdash; showing songs instead.</span>
            <button
              type="button"
              className="im-online-retry-btn"
              onClick={() => runSearch('youtube-playlists')}
              disabled={onlineBusy}
            >
              Retry
            </button>
          </div>
        )}

        {providerWarnings.length > 0 && (
          <div className="im-provider-warnings" role="status">
            {providerWarnings.map((w, i) => (
              <div key={`${w.provider}-${i}`} className="im-provider-warn-item">
                <b>{w.provider}:</b> {w.message}
              </div>
            ))}
          </div>
        )}

        {onlineError && <div className="jam-online-error" role="alert">{onlineError}</div>}
        {notice && <div className="im-online-notice" role="status">{notice}</div>}

        <div className="im-online-results">
          {!onlineBusy && items.length > 0 && (
            <div className="im-online-grid">
              {items.map((item, idx) => {
                const cleaned = cleanTrackTitle(item.title, item.artist, item.album || '');
                const active = currentTrack?.id === item.id;
                const queued = smartQueue.some(q => q.id === item.id);
                const src = item.source || 'youtube';
                const providerLabel = item.isPlaylist ? 'Playlist' : (PROVIDER_META[src]?.label || src);
                const rawAudius = item._rawAudius || item;
                const audiusElig = src === 'audius' ? getAudiusDownloadEligibility(rawAudius) : null;
                const saved = src === 'audius' ? isTrackAlreadySaved(rawAudius) : false;
                const saving = src === 'audius' ? savingIds.includes(rawAudius?.id) : false;

                return (
                  <article
                    className={`im-online-card im-stagger-item ${active ? 'is-playing' : ''}`}
                    style={{ '--stagger': Math.min(idx, 11) }}
                    key={item.id}
                  >
                    <div className="im-online-card-art">
                      <TrackArtwork track={{ ...item, title: cleaned.title }} size={180} className="im-online-cover" />
                      <button
                        type="button"
                        className="im-online-play-fab"
                        title={active && isPlaying ? 'Pause' : 'Play'}
                        aria-label={active && isPlaying ? `Pause ${cleaned.title}` : `Play ${cleaned.title}`}
                        onClick={() => playNormalizedItem(item)}
                      >
                        {active && isPlaying ? <PauseIcon /> : <PlayIcon />}
                      </button>
                    </div>
                    <div className="im-online-card-body">
                      <div className="im-online-card-top">
                        <strong className="im-clamp-2" title={item.title}>{cleaned.title}</strong>
                        <div className="im-online-menu-wrap" onClick={e => e.stopPropagation()}>
                          <button
                            type="button"
                            className="im-online-more-btn"
                            title="More options"
                            aria-label={`Options for ${cleaned.title}`}
                            aria-expanded={openMenuId === item.id}
                            onClick={() => setOpenMenuId(id => (id === item.id ? null : item.id))}
                          >
                            <MoreHorizontal size={17} />
                          </button>
                          {openMenuId === item.id && (
                            <div className="im-online-card-menu im-glass" role="menu">
                              <button type="button" role="menuitem" onClick={() => { setOpenMenuId(null); handleQueueAction(item, 'next'); }}>
                                Play Next
                              </button>
                              <button type="button" role="menuitem" onClick={() => { setOpenMenuId(null); handleQueueAction(item, 'add'); }}>
                                Add to Queue
                              </button>
                              {src === 'audius' && audiusElig?.eligible && (
                                <button
                                  type="button"
                                  role="menuitem"
                                  disabled={saved || saving}
                                  onClick={() => { setOpenMenuId(null); saveAudius(item); }}
                                >
                                  {saved ? 'Saved to Library' : saving ? 'Saving...' : 'Save to Cloud Library'}
                                </button>
                              )}
                            </div>
                          )}
                        </div>
                      </div>
                      <small className="im-online-card-sub">
                        <span className={`im-source-pill is-${src}`}>{providerLabel}</span>
                        <span>{cleaned.artist}{queued ? ' \u00b7 Queued' : ''}</span>
                      </small>
                      {item.availability && (
                        <small className="im-avail-tag">{item.availability}</small>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          )}

          {!onlineBusy && !onlineError && !playlistUnavailable && !items.length && (
            <EmptyState
              title="Discover authorized online music"
              description="Choose a provider (YouTube, Spotify Embeds, Audius, Jamendo, Apple iTunes, Internet Archive or All) and search across Tamil, Telugu, Hindi, Malayalam, Kannada & English tracks."
            />
          )}

          {onlineBusy && <SkeletonCards count={6} />}
        </div>

        <footer className="im-online-footer">
          YouTube &amp; Spotify use official embedded players &middot; Apple iTunes plays 30s official previews &middot; Audius/Jamendo/Archive stream permitted audio.
        </footer>
      </section>
    </div>
  );
}
