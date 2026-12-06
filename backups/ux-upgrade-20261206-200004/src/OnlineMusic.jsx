import React, { useMemo, useState } from 'react';

const decode = s => String(s || '')
  .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
  .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCharCode(parseInt(n, 16)))
  .replace(/&quot;/g, '"')
  .replace(/&apos;/g, "'")
  .replace(/&lt;/g, '<')
  .replace(/&gt;/g, '>')
  .replace(/&amp;/g, '&');

const isShort = v => {
  const title = String(v?.title || '');
  const desc = String(v?.description || '');
  const watchUrl = String(v?.watchUrl || '');
  const dur = Number(v?.durationSeconds || 0);
  if (/#shorts?\b/i.test(title) || /#shorts?\b/i.test(desc)) return true;
  if (/youtube\.com\/shorts\//i.test(watchUrl)) return true;
  if (dur > 0 && dur < 75) return true;
  return false;
};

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

function normalizeAudiusTrack(track) {
  const base = track._audiusBase || 'https://discoveryprovider.audius.co/v1';
  const title = decode(track.title) || 'Untitled track';
  const artist = decode(track.user?.name) || 'Audius artist';
  const artwork = track.artwork?.['480x480'] || track.artwork?.['150x150'] || '';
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
    artwork,
    duration: Number(track.duration) || 0,
    filename: `${title}.mp3`,
    storage_path: `${base}/tracks/${encodeURIComponent(track.id)}/stream?app_name=isai_mazhai`,
    is_downloadable: track.is_downloadable === true,
    is_download_gated: track.is_download_gated === true,
    access: track.access || null,
    download: track.download || null
  };
}

function normalizeYouTubeItem(item, isList) {
  const ytId = isList ? item.playlistId : item.videoId;
  const title = decode(item.title) || (isList ? 'Untitled playlist' : 'Untitled song');
  const artist = decode(item.channelTitle) || 'YouTube';
  return {
    id: `online-youtube-${isList ? 'list-' : ''}${ytId}`,
    youtubeId: ytId,
    isPlaylist: !!isList,
    source: 'youtube',
    _isOnline: true,
    _source: isList ? 'YouTube Playlist' : 'YouTube',
    title,
    artist,
    artwork: item.thumbnail || '',
    duration: Number(item.durationSeconds) || 0
  };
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

const SaveIcon = () => (
  <svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true">
    <path d="M12 4v11m0 0l-4-4m4 4l4-4M5 19h14" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" fill="none" />
  </svg>
);

const SearchIcon = () => (
  <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
    <circle cx="11" cy="11" r="6.5" stroke="currentColor" strokeWidth="2" fill="none" />
    <path d="M16 16l4.5 4.5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
  </svg>
);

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
  const [source, setSource] = useState('youtube');
  const [kind, setKind] = useState('songs');
  const [onlineTracks, setOnlineTracks] = useState([]);
  const [youtubeVideos, setYoutubeVideos] = useState([]);
  const [youtubePlaylists, setYoutubePlaylists] = useState([]);
  const [onlineBusy, setOnlineBusy] = useState(false);
  const [onlineError, setOnlineError] = useState('');
  const [notice, setNotice] = useState('');
  const [savingIds, setSavingIds] = useState([]);
  const [savedIds, setSavedIds] = useState([]);

  const activeSection = source === 'audius'
    ? 'audius-songs'
    : (kind === 'playlists' ? 'youtube-playlists' : 'youtube-songs');

  const savedFingerprintSet = useMemo(() => {
    const set = new Set();
    librarySongs.forEach(s => {
      if (!s.deleted_at && s.fingerprint) set.add(s.fingerprint);
    });
    return set;
  }, [librarySongs]);

  function isTrackAlreadySaved(track) {
    if (!track?.id) return false;
    if (savedIds.includes(track.id)) return true;
    if (savedFingerprintSet.has(`audius:${track.id}`)) return true;
    const normTitle = decode(track.title || '').trim().toLowerCase();
    const normArtist = decode(track.user?.name || '').trim().toLowerCase();
    if (normTitle && normArtist) {
      return librarySongs.some(s =>
        !s.deleted_at &&
        String(s.title || '').trim().toLowerCase() === normTitle &&
        String(s.artist || '').trim().toLowerCase() === normArtist
      );
    }
    return false;
  }

  async function searchAudius(query = onlineQuery) {
    const term = query.trim();
    if (!term) {
      setOnlineError('Enter a song, artist or genre to explore.');
      return;
    }
    setOnlineBusy(true);
    setOnlineError('');
    setNotice('');
    setOnlineTracks([]);
    try {
      const bases = ['https://discoveryprovider.audius.co/v1', 'https://api.audius.co/v1'];
      let tracks = null;
      let lastError = null;
      for (const base of bases) {
        try {
          const url = `${base}/tracks/search?query=${encodeURIComponent(term)}&limit=24&app_name=isai_mazhai`;
          const response = await fetch(url, { headers: { Accept: 'application/json' } });
          if (!response.ok) throw new Error(`Audius returned ${response.status}`);
          const json = await response.json();
          if (!Array.isArray(json.data)) throw new Error('Unexpected Audius response');
          tracks = json.data.map(track => ({ ...track, _audiusBase: base }));
          break;
        } catch (error) {
          lastError = error;
        }
      }
      if (!tracks) throw lastError || new Error('Audius is unavailable right now.');
      setOnlineTracks(tracks);
      if (!tracks.length) setOnlineError('No Audius songs found. Try another search.');
    } catch (error) {
      setOnlineError(error.message || 'Could not connect to Audius. Please try again.');
    } finally {
      setOnlineBusy(false);
    }
  }

  async function searchYouTube(kindArg = kind, query = onlineQuery) {
    const term = query.trim();
    if (!term) {
      setOnlineError('Enter a song, artist or movie name.');
      return;
    }
    if (!supabase) {
      setOnlineError('Supabase is not connected. Please sign in and try again.');
      return;
    }
    const wantPlaylists = kindArg === 'playlists';
    setOnlineBusy(true);
    setOnlineError('');
    setNotice('');
    if (wantPlaylists) setYoutubePlaylists([]);
    else setYoutubeVideos([]);
    try {
      const { data, error } = await supabase.functions.invoke('youtube-search', {
        body: { query: term, maxResults: 24, type: wantPlaylists ? 'playlist' : 'video' }
      });
      if (error) throw error;
      if (data?.error) throw new Error(data.error);
      if (wantPlaylists) {
        if (!Array.isArray(data?.playlists)) {
          throw new Error('Playlist search needs the updated youtube-search function.');
        }
        setYoutubePlaylists(data.playlists);
        if (!data.playlists.length) setOnlineError('No YouTube playlists found. Try another search.');
      } else {
        if (!Array.isArray(data?.videos)) throw new Error('Unexpected YouTube search response.');
        const clean = data.videos.filter(v => v.videoId && !isShort(v));
        setYoutubeVideos(clean);
        if (!clean.length) setOnlineError('No YouTube songs found (Shorts filtered out). Try another search.');
      }
    } catch (error) {
      setOnlineError(error.message || 'YouTube search failed. Please try again.');
    } finally {
      setOnlineBusy(false);
    }
  }

  function searchOnline() {
    if (source === 'youtube') {
      if (kind === 'songs') setYoutubeVideos([]);
      else setYoutubePlaylists([]);
      searchYouTube(kind);
    } else {
      searchAudius();
    }
  }

  function selectSection(section) {
    setOnlineError('');
    setNotice('');
    if (section === 'youtube-songs') {
      setSource('youtube');
      setKind('songs');
      if (onlineQuery.trim() && !youtubeVideos.length) searchYouTube('songs');
    } else if (section === 'youtube-playlists') {
      setSource('youtube');
      setKind('playlists');
      if (onlineQuery.trim() && !youtubePlaylists.length) searchYouTube('playlists');
    } else {
      setSource('audius');
      if (onlineQuery.trim() && !onlineTracks.length) searchAudius();
    }
  }

  async function playAudiusTrack(track) {
    if (!track?.id || !onPlayTrack) return;
    const normalized = normalizeAudiusTrack(track);
    if (currentTrack?.id === normalized.id && isPlaying) {
      onPauseTrack?.();
      return;
    }
    try {
      setOnlineError('');
      await onPlayTrack(normalized);
    } catch (error) {
      setOnlineError(error?.message || 'Playback failed. This track may not be streamable in your region.');
    }
  }

  async function playYouTubeItem(item, isList) {
    const ytId = isList ? item?.playlistId : item?.videoId;
    if (!ytId) return;
    if (isList ? !/^[a-zA-Z0-9_-]{10,64}$/.test(ytId) : !/^[a-zA-Z0-9_-]{11}$/.test(ytId)) return;
    const normalized = normalizeYouTubeItem(item, isList);
    if (currentTrack?.id === normalized.id && isPlaying) {
      onPauseTrack?.();
      return;
    }
    setOnlineError('');
    await onPlayTrack?.(normalized);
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

  async function fetchAuthorizedAudiusDownload(track) {
    const base = track._audiusBase || 'https://discoveryprovider.audius.co/v1';
    const candidates = [];
    if (track.download?.url) {
      candidates.push(track.download.url);
      if (Array.isArray(track.download.mirrors)) {
        try {
          const parsed = new URL(track.download.url);
          track.download.mirrors.forEach(mirror => {
            candidates.push(`${String(mirror).replace(/\/+$/, '')}${parsed.pathname}${parsed.search}`);
          });
        } catch {
          // Ignore malformed mirror URL
        }
      }
    }
    candidates.push(`${base}/tracks/${encodeURIComponent(track.id)}/download?app_name=isai_mazhai`);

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

  async function saveAudius(track) {
    if (!track?.id) return;
    if (savingIds.includes(track.id)) return;
    if (!supabase) {
      setOnlineError('Supabase is not connected.');
      return;
    }

    const eligibility = getAudiusDownloadEligibility(track);
    if (!eligibility.eligible) {
      setOnlineError(eligibility.reason);
      return;
    }

    if (isTrackAlreadySaved(track)) {
      setNotice(`Already in your library: ${decode(track.title) || 'Track'}`);
      return;
    }

    setSavingIds(ids => (ids.includes(track.id) ? ids : [...ids, track.id]));
    setOnlineError('');
    setNotice('');

    let uploadedPath = null;
    try {
      const { data: userData, error: userErr } = await supabase.auth.getUser();
      if (userErr) throw userErr;
      const uid = userData?.user?.id;
      if (!uid) throw new Error('Please sign in to save songs to your library.');

      const fingerprint = `audius:${track.id}`;
      const { data: existingRows, error: dupErr } = await supabase
        .from('songs')
        .select('id')
        .eq('user_id', uid)
        .eq('fingerprint', fingerprint)
        .limit(1);

      if (dupErr) throw dupErr;
      if (existingRows && existingRows.length > 0) {
        setSavedIds(ids => (ids.includes(track.id) ? ids : [...ids, track.id]));
        setNotice(`Already in your library: ${decode(track.title) || 'Track'}`);
        return;
      }

      const { blob, contentType } = await fetchAuthorizedAudiusDownload(track);

      const title = decode(track.title) || 'Untitled track';
      const artist = decode(track.user?.name) || 'Audius artist';
      const origExtMatch = String(track.orig_filename || '').match(/\.([a-z0-9]{2,5})$/i);
      const mimeKey = String(contentType || '').split(';')[0].trim().toLowerCase();
      const ext = (origExtMatch && origExtMatch[1].toLowerCase()) || AUDIO_EXT_BY_MIME[mimeKey] || 'mp3';
      const safe = `${artist} - ${title}`
        .replace(/[^a-zA-Z0-9 _.-]/g, '')
        .trim()
        .replace(/\s+/g, '_')
        .slice(0, 90) || `audius_${track.id}`;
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
        album: track.genre || null,
        filename,
        duration: Math.round(Number(track.duration) || 0),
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

      setSavedIds(ids => (ids.includes(track.id) ? ids : [...ids, track.id]));
      if (onSongSaved) {
        await onSongSaved(ins.data || row, blob);
      }
      window.dispatchEvent(new Event('im-songs-changed'));
      setNotice(`Saved to your cloud library: ${title}`);
    } catch (error) {
      if (uploadedPath) {
        await supabase.storage.from('music').remove([uploadedPath]).catch(() => {});
      }
      setOnlineError('Save failed: ' + (error?.message || error));
    } finally {
      setSavingIds(ids => ids.filter(id => id !== track.id));
    }
  }

  if (!open) return null;

  const activeListLength = activeSection === 'youtube-songs'
    ? youtubeVideos.length
    : activeSection === 'youtube-playlists'
      ? youtubePlaylists.length
      : onlineTracks.length;

  return (
    <div className="im-online-overlay">
      <section className="im-online-page">
        <header className="im-online-header">
          <div>
            <span className="im-online-kicker">ISAI MAZHAI &middot; DISCOVER</span>
            <h2>Online Music</h2>
            <p>Discover Tamil songs, playlists and independent music.</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close Online Music">&times;</button>
        </header>

        <div className="im-online-source-switch" role="tablist" aria-label="Online music sources">
          <button
            type="button"
            role="tab"
            aria-selected={source === 'youtube'}
            className={source === 'youtube' ? 'active' : ''}
            onClick={() => selectSection(kind === 'playlists' ? 'youtube-playlists' : 'youtube-songs')}
          >
            YouTube Music
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={source === 'audius'}
            className={source === 'audius' ? 'active' : ''}
            onClick={() => selectSection('audius-songs')}
          >
            Audius
          </button>
        </div>

        <div className="im-online-sections" role="tablist" aria-label="Organized online results">
          <button
            type="button"
            role="tab"
            aria-selected={activeSection === 'youtube-songs'}
            className={activeSection === 'youtube-songs' ? 'active' : ''}
            onClick={() => selectSection('youtube-songs')}
          >
            YouTube Songs {youtubeVideos.length > 0 ? `(${youtubeVideos.length})` : ''}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeSection === 'youtube-playlists'}
            className={activeSection === 'youtube-playlists' ? 'active' : ''}
            onClick={() => selectSection('youtube-playlists')}
          >
            YouTube Playlists {youtubePlaylists.length > 0 ? `(${youtubePlaylists.length})` : ''}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeSection === 'audius-songs'}
            className={activeSection === 'audius-songs' ? 'active' : ''}
            onClick={() => selectSection('audius-songs')}
          >
            Audius Songs {onlineTracks.length > 0 ? `(${onlineTracks.length})` : ''}
          </button>
        </div>

        <div className="im-online-searchbar">
          <span><SearchIcon /></span>
          <input
            value={onlineQuery}
            onChange={e => setOnlineQuery(e.target.value)}
            onKeyDown={e => { if (e.key === 'Enter') searchOnline(); }}
            placeholder={
              activeSection === 'youtube-songs'
                ? 'Search Tamil songs, movies or singers...'
                : activeSection === 'youtube-playlists'
                  ? 'Search YouTube playlists, jukeboxes or singers...'
                  : 'Search Audius song, artist or genre...'
            }
          />
          <button disabled={onlineBusy} onClick={searchOnline}>
            {onlineBusy ? 'Searching...' : 'Search'}
          </button>
        </div>

        {onlineError && <div className="jam-online-error" role="alert">{onlineError}</div>}
        {notice && <div className="im-online-notice" role="status">{notice}</div>}

        <div className="im-online-results">
          {activeSection === 'youtube-songs' && youtubeVideos.map(video => {
            const normalized = normalizeYouTubeItem(video, false);
            const active = currentTrack?.id === normalized.id;
            const queued = smartQueue.some(q => q.id === normalized.id);
            return (
              <div className={'jam-online-track' + (active ? ' is-playing' : '')} key={video.videoId}>
                {video.thumbnail
                  ? <img src={video.thumbnail} alt="" loading="lazy" />
                  : <div className="jam-search-art"><PlayIcon /></div>}
                <div className="jam-search-info">
                  <strong>{normalized.title}</strong>
                  <small>
                    <span className="im-source-pill is-youtube">YouTube &middot; Song</span>{' '}
                    {normalized.artist}
                  </small>
                </div>
                <div className="im-online-actions">
                  <button
                    type="button"
                    className="im-online-queue-btn"
                    title="Play next"
                    onClick={() => handleQueueAction(normalized, 'next')}
                  >
                    Next
                  </button>
                  <button
                    type="button"
                    className="im-online-queue-btn"
                    title={queued ? 'Already in queue' : 'Add to queue'}
                    onClick={() => handleQueueAction(normalized, 'add')}
                  >
                    {queued ? 'Queued' : '+ Queue'}
                  </button>
                  <button
                    type="button"
                    title={active && isPlaying ? 'Pause' : 'Play'}
                    onClick={() => playYouTubeItem(video, false)}
                  >
                    {active && isPlaying ? <PauseIcon /> : <PlayIcon />}
                  </button>
                </div>
              </div>
            );
          })}

          {activeSection === 'youtube-playlists' && youtubePlaylists.map(list => {
            const normalized = normalizeYouTubeItem(list, true);
            const active = currentTrack?.id === normalized.id;
            const queued = smartQueue.some(q => q.id === normalized.id);
            return (
              <div className={'jam-online-track' + (active ? ' is-playing' : '')} key={list.playlistId}>
                {list.thumbnail
                  ? <img src={list.thumbnail} alt="" loading="lazy" />
                  : <div className="jam-search-art"><PlayIcon /></div>}
                <div className="jam-search-info">
                  <strong>{normalized.title}</strong>
                  <small>
                    <span className="im-source-pill is-youtube-list">YouTube &middot; Playlist</span>{' '}
                    {normalized.artist}
                  </small>
                </div>
                <div className="im-online-actions">
                  <button
                    type="button"
                    className="im-online-queue-btn"
                    title="Play next"
                    onClick={() => handleQueueAction(normalized, 'next')}
                  >
                    Next
                  </button>
                  <button
                    type="button"
                    className="im-online-queue-btn"
                    title={queued ? 'Already in queue' : 'Add playlist to queue'}
                    onClick={() => handleQueueAction(normalized, 'add')}
                  >
                    {queued ? 'Queued' : '+ Queue'}
                  </button>
                  <button
                    type="button"
                    title={active && isPlaying ? 'Pause playlist' : 'Play playlist'}
                    onClick={() => playYouTubeItem(list, true)}
                  >
                    {active && isPlaying ? <PauseIcon /> : <PlayIcon />}
                  </button>
                </div>
              </div>
            );
          })}

          {activeSection === 'audius-songs' && onlineTracks.map(track => {
            const normalized = normalizeAudiusTrack(track);
            const art = track.artwork?.['150x150'] || track.artwork?.['480x480'];
            const duration = track.duration
              ? `${Math.floor(track.duration / 60)}:${String(track.duration % 60).padStart(2, '0')}`
              : 'Online track';
            const eligibility = getAudiusDownloadEligibility(track);
            const saved = isTrackAlreadySaved(track);
            const saving = savingIds.includes(track.id);
            const active = currentTrack?.id === normalized.id;
            const queued = smartQueue.some(q => q.id === normalized.id);
            return (
              <div className={'jam-online-track' + (active ? ' is-playing' : '')} key={track.id}>
                {art ? <img src={art} alt="" loading="lazy" /> : <div className="jam-search-art"><PlayIcon /></div>}
                <div className="jam-search-info">
                  <strong>{normalized.title}</strong>
                  <small>
                    <span className="im-source-pill is-audius">Audius &middot; Song</span>{' '}
                    {normalized.artist} &middot; {duration}
                  </small>
                </div>
                <div className="im-online-actions">
                  <button
                    type="button"
                    className="im-online-queue-btn"
                    title="Play next"
                    onClick={() => handleQueueAction(normalized, 'next')}
                  >
                    Next
                  </button>
                  <button
                    type="button"
                    className="im-online-queue-btn"
                    title={queued ? 'Already in queue' : 'Add to queue'}
                    onClick={() => handleQueueAction(normalized, 'add')}
                  >
                    {queued ? 'Queued' : '+ Queue'}
                  </button>
                  <button
                    type="button"
                    className="im-online-save"
                    disabled={!eligibility.eligible || saved || saving}
                    title={
                      saved
                        ? 'Already saved in your library'
                        : eligibility.eligible
                          ? 'Save authorized track to your cloud library'
                          : eligibility.reason
                    }
                    onClick={() => saveAudius(track)}
                  >
                    {saved
                      ? 'Saved'
                      : saving
                        ? 'Saving...'
                        : eligibility.eligible
                          ? <><SaveIcon /> Save</>
                          : 'Unavailable'}
                  </button>
                  <button
                    type="button"
                    title={active && isPlaying ? 'Pause track' : 'Play track'}
                    onClick={() => playAudiusTrack(track)}
                  >
                    {active && isPlaying ? <PauseIcon /> : <PlayIcon />}
                  </button>
                </div>
              </div>
            );
          })}

          {!onlineBusy && !onlineError && !activeListLength && (
            <div className="jam-empty">
              <strong>Find your next favourite</strong>
              <p>
                {activeSection === 'youtube-songs'
                  ? 'Search Tamil songs, movie songs, albums or singers (Shorts filtered).'
                  : activeSection === 'youtube-playlists'
                    ? 'Search YouTube jukeboxes, hit playlists or singers.'
                    : 'Search independent artists on Audius. Only artist-authorized tracks can be saved.'}
              </p>
            </div>
          )}

          {onlineBusy && (
            <div className="im-online-loading">
              Searching {source === 'youtube' ? (kind === 'playlists' ? 'YouTube Playlists' : 'YouTube Songs') : 'Audius Songs'}...
            </div>
          )}
        </div>

        <footer className="im-online-footer">
          {source === 'youtube'
            ? 'YouTube \u00b7 Official IFrame Player \u00b7 Shorts hidden \u00b7 Songs & Playlists separated'
            : 'Powered by Audius \u00b7 Independent artists \u00b7 Save enabled only when artist permits downloads'}
          {currentTrack?._isOnline && <span> &middot; Playing: {currentTrack.title}</span>}
        </footer>
      </section>
    </div>
  );
}
