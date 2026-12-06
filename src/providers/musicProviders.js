export const PROVIDER_META = {
  youtube: { label: 'YouTube', availability: 'Full-Track Official Embed', priority: 1 },
  spotify: { label: 'Spotify', availability: 'Official Spotify Embed', priority: 2 },
  audius: { label: 'Audius', availability: 'Full Stream (Audius)', priority: 3 },
  jamendo: { label: 'Jamendo', availability: 'Full Stream (CC)', priority: 4 },
  itunes: { label: 'Apple iTunes', availability: '30s Official Preview', priority: 5 },
  archive: { label: 'Internet Archive', availability: 'Free Audio Stream', priority: 6 },
  global: { label: 'Global', availability: 'Community Full Track', priority: 7 },
  personal: { label: 'Library', availability: 'Personal Cloud', priority: 8 }
};

export const LANGUAGE_OPTIONS = [
  { value: 'all', label: 'All Languages', iso: '', keyword: '' },
  { value: 'tamil', label: 'Tamil', iso: 'ta', keyword: 'Tamil' },
  { value: 'telugu', label: 'Telugu', iso: 'te', keyword: 'Telugu' },
  { value: 'hindi', label: 'Hindi', iso: 'hi', keyword: 'Hindi' },
  { value: 'malayalam', label: 'Malayalam', iso: 'ml', keyword: 'Malayalam' },
  { value: 'kannada', label: 'Kannada', iso: 'kn', keyword: 'Kannada' },
  { value: 'english', label: 'English', iso: 'en', keyword: 'English' }
];

export const decodeHtmlEntities = (s) =>
  String(s || '')
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCharCode(parseInt(n, 16)))
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');

export function isShortYouTubeVideo(v) {
  const title = String(v?.title || '');
  const desc = String(v?.description || '');
  const watchUrl = String(v?.watchUrl || '');
  const dur = Number(v?.durationSeconds || 0);
  if (/#shorts?\b/i.test(title) || /#shorts?\b/i.test(desc)) return true;
  if (/youtube\.com\/shorts\//i.test(watchUrl)) return true;
  if (dur > 0 && dur < 75) return true;
  return false;
}

export function getLangMeta(language = 'all') {
  return LANGUAGE_OPTIONS.find((l) => l.value === language) || LANGUAGE_OPTIONS[0];
}

export function applyLanguageTerm(query, language = 'all') {
  const clean = String(query || '').trim();
  const lang = getLangMeta(language);
  if (!clean || !lang.keyword) return clean;
  const lower = clean.toLowerCase();
  if (lower.includes(lang.keyword.toLowerCase())) return clean;
  return `${clean} ${lang.keyword}`;
}

export function detectLanguageLabel(text = '', fallback = 'all') {
  const s = String(text || '');
  if (/[\u0B80-\u0BFF]|\btamil\b/i.test(s)) return 'Tamil';
  if (/[\u0C00-\u0C7F]|\btelugu\b/i.test(s)) return 'Telugu';
  if (/[\u0900-\u097F]|\bhindi\b|\bbollywood\b/i.test(s)) return 'Hindi';
  if (/[\u0D00-\u0D7F]|\bmalayalam\b/i.test(s)) return 'Malayalam';
  if (/[\u0C80-\u0CFF]|\bkannada\b/i.test(s)) return 'Kannada';
  const lang = getLangMeta(fallback);
  return lang.value !== 'all' ? lang.label : 'Multi';
}

export function dedupeTracks(items = []) {
  const seenIds = new Set();
  const seenKeys = new Set();
  const out = [];
  for (const item of items) {
    if (!item || !item.id) continue;
    if (seenIds.has(item.id)) continue;
    const normTitle = String(item.title || '').trim().toLowerCase().replace(/[^a-z0-9\u0B80-\u0BFF]+/g, '');
    const normArtist = String(item.artist || '').trim().toLowerCase().replace(/[^a-z0-9\u0B80-\u0BFF]+/g, '');
    const key = `${item.source || 'personal'}:${normTitle}:${normArtist}`;
    if (normTitle && seenKeys.has(key)) continue;
    seenIds.add(item.id);
    if (normTitle) seenKeys.add(key);
    out.push(item);
  }
  return out;
}

export function parseSpotifyInput(input = '') {
  const raw = String(input || '').trim();
  if (!raw) return null;
  const uriMatch = raw.match(/^spotify:(track|album|playlist):([a-zA-Z0-9]{10,40})$/i);
  if (uriMatch) {
    return { kind: uriMatch[1].toLowerCase(), id: uriMatch[2] };
  }
  const urlMatch = raw.match(/open\.spotify\.com\/(?:intl-[a-z-]+\/)?(track|album|playlist)\/([a-zA-Z0-9]{10,40})/i);
  if (urlMatch) {
    return { kind: urlMatch[1].toLowerCase(), id: urlMatch[2] };
  }
  return null;
}

export async function resolveSpotifyInput(input) {
  const parsed = parseSpotifyInput(input);
  if (!parsed) return null;
  const webUrl = `https://open.spotify.com/${parsed.kind}/${parsed.id}`;
  let title = `Spotify ${parsed.kind === 'album' ? 'Album' : parsed.kind === 'playlist' ? 'Playlist' : 'Track'}`;
  let artist = 'Spotify';
  let artwork = '';

  try {
    const res = await fetch(`https://open.spotify.com/oembed?url=${encodeURIComponent(webUrl)}`);
    if (res.ok) {
      const data = await res.json();
      if (data.title) title = decodeHtmlEntities(data.title);
      if (data.author_name) artist = decodeHtmlEntities(data.author_name);
      if (data.thumbnail_url) artwork = data.thumbnail_url;
    }
  } catch {
    // Fallback to bare embed metadata when offline/blocked
  }

  return {
    id: `online-spotify-${parsed.kind}-${parsed.id}`,
    spotifyId: parsed.id,
    spotifyKind: parsed.kind,
    source: 'spotify',
    _isOnline: true,
    _source: 'Spotify',
    title,
    artist,
    album: parsed.kind === 'album' ? title : null,
    artwork,
    duration: 0,
    language: detectLanguageLabel(`${title} ${artist}`, 'all'),
    availability: 'Official Spotify Embed (requires Spotify login/Premium for full track)',
    embedUrl: `https://open.spotify.com/embed/${parsed.kind}/${parsed.id}?utm_source=generator&theme=0`,
    externalUrl: webUrl
  };
}

const loggedProviderNotes = new Set();
function logProviderSetupNote(providerKey, message) {
  if (!message || loggedProviderNotes.has(providerKey)) return;
  loggedProviderNotes.add(providerKey);
  console.info(`[Providers] ${providerKey}: ${message}`);
}

function preferHqYouTubeThumb(url = '', videoId = '') {
  const raw = String(url || '').trim();
  if (raw && /\/(?:hqdefault|sddefault|maxresdefault)\./i.test(raw)) return raw;
  if (raw && /\/(?:default|mqdefault)\./i.test(raw)) {
    return raw.replace(/\/(?:default|mqdefault)\./i, '/hqdefault.');
  }
  if (videoId && /^[a-zA-Z0-9_-]{8,15}$/.test(videoId)) {
    return `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;
  }
  return raw;
}

export async function searchYouTubeProvider({ query, language = 'all', type = 'video', supabase }) {
  const term = applyLanguageTerm(query, language);
  if (!term) return { items: [], playlists: [], status: 'empty' };
  const langMeta = getLangMeta(language);
  const ytKey = (import.meta.env.VITE_YOUTUBE_API_KEY || '').trim();

  // 1. Try existing secure Supabase Edge Function first
  if (supabase) {
    try {
      const { data, error } = await supabase.functions.invoke('youtube-search', {
        body: {
          query: term,
          maxResults: 20,
          type: type === 'playlist' ? 'playlist' : 'video',
          relevanceLanguage: langMeta.iso || 'ta'
        }
      });
      if (!error && !data?.error) {
        if (type === 'playlist' && Array.isArray(data?.playlists)) {
          const playlists = data.playlists.map((p) => ({
            id: `online-youtube-list-${p.playlistId}`,
            youtubeId: p.playlistId,
            isPlaylist: true,
            source: 'youtube',
            _isOnline: true,
            _source: 'YouTube Playlist',
            title: decodeHtmlEntities(p.title) || 'Untitled playlist',
            artist: decodeHtmlEntities(p.channelTitle) || 'YouTube',
            album: 'YouTube Playlist',
            artwork: preferHqYouTubeThumb(p.thumbnail || ''),
            duration: 0,
            language: detectLanguageLabel(`${p.title} ${p.channelTitle}`, language),
            availability: 'Official YouTube Playlist Embed'
          }));
          return { items: playlists, playlists, status: 'ok' };
        }
        if (type !== 'playlist' && Array.isArray(data?.videos)) {
          const items = data.videos
            .filter((v) => v.videoId && !isShortYouTubeVideo(v))
            .map((v) => ({
              id: `online-youtube-${v.videoId}`,
              youtubeId: v.videoId,
              isPlaylist: false,
              source: 'youtube',
              _isOnline: true,
              _source: 'YouTube',
              title: decodeHtmlEntities(v.title) || 'Untitled video',
              artist: decodeHtmlEntities(v.channelTitle) || 'YouTube',
              album: null,
              artwork: preferHqYouTubeThumb(v.thumbnail || '', v.videoId),
              duration: Number(v.durationSeconds) || 0,
              language: detectLanguageLabel(`${v.title} ${v.channelTitle}`, language),
              availability: 'Full Track (Official YouTube Embed)'
            }));
          return { items, playlists: [], status: 'ok' };
        }
      }
    } catch (err) {
      console.warn('[Providers] youtube-search edge call skipped:', err?.message || err);
    }
  }

  // 2. Client VITE_YOUTUBE_API_KEY fallback if configured
  if (ytKey) {
    const params = new URLSearchParams({
      part: 'snippet',
      q: term,
      type: type === 'playlist' ? 'playlist' : 'video',
      maxResults: '20',
      regionCode: 'IN',
      key: ytKey
    });
    if (langMeta.iso) params.set('relevanceLanguage', langMeta.iso);
    if (type !== 'playlist') {
      params.set('videoEmbeddable', 'true');
      params.set('videoSyndicated', 'true');
    }

    const res = await fetch(`https://www.googleapis.com/youtube/v3/search?${params.toString()}`);
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data?.error?.message || `YouTube API returned ${res.status}`);
    }

    if (type === 'playlist') {
      const playlists = (data.items || [])
        .filter((it) => it.id?.playlistId)
        .map((it) => ({
          id: `online-youtube-list-${it.id.playlistId}`,
          youtubeId: it.id.playlistId,
          isPlaylist: true,
          source: 'youtube',
          _isOnline: true,
          _source: 'YouTube Playlist',
          title: decodeHtmlEntities(it.snippet?.title) || 'Untitled playlist',
          artist: decodeHtmlEntities(it.snippet?.channelTitle) || 'YouTube',
          album: 'YouTube Playlist',
          artwork: preferHqYouTubeThumb(it.snippet?.thumbnails?.high?.url || it.snippet?.thumbnails?.medium?.url || ''),
          duration: 0,
          language: detectLanguageLabel(`${it.snippet?.title} ${it.snippet?.channelTitle}`, language),
          availability: 'Official YouTube Playlist Embed'
        }));
      return { items: playlists, playlists, status: 'ok' };
    }

    const items = (data.items || [])
      .filter((it) => it.id?.videoId)
      .filter((it) => !/#shorts?\b/i.test(it.snippet?.title || ''))
      .map((it) => ({
        id: `online-youtube-${it.id.videoId}`,
        youtubeId: it.id.videoId,
        isPlaylist: false,
        source: 'youtube',
        _isOnline: true,
        _source: 'YouTube',
        title: decodeHtmlEntities(it.snippet?.title) || 'Untitled video',
        artist: decodeHtmlEntities(it.snippet?.channelTitle) || 'YouTube',
        album: null,
        artwork: preferHqYouTubeThumb(it.snippet?.thumbnails?.high?.url || it.snippet?.thumbnails?.medium?.url || '', it.id.videoId),
        duration: 0,
        language: detectLanguageLabel(`${it.snippet?.title} ${it.snippet?.channelTitle}`, language),
        availability: 'Full Track (Official YouTube Embed)'
      }));
    return { items, playlists: [], status: 'ok' };
  }

  logProviderSetupNote('YouTube', 'Requires VITE_YOUTUBE_API_KEY in .env.local or deployed youtube-search Supabase Edge Function.');
  return {
    items: [],
    playlists: [],
    status: 'setup_needed',
    setupNeeded: true
  };
}

export async function searchSpotifyProvider({ query, language = 'all', supabase }) {
  const direct = await resolveSpotifyInput(query);
  if (direct) {
    return { items: [direct], status: 'ok' };
  }

  const term = applyLanguageTerm(query, language);
  if (!term) return { items: [], status: 'empty' };

  if (supabase) {
    try {
      const { data, error } = await supabase.functions.invoke('spotify-search', {
        body: { query: term, language }
      });
      if (!error && Array.isArray(data?.tracks)) {
        const items = data.tracks.map((t) => ({
          id: `online-spotify-${t.kind || 'track'}-${t.id}`,
          spotifyId: t.id,
          spotifyKind: t.kind || 'track',
          source: 'spotify',
          _isOnline: true,
          _source: 'Spotify',
          title: decodeHtmlEntities(t.title) || 'Untitled track',
          artist: decodeHtmlEntities(t.artist) || 'Spotify',
          album: t.album || null,
          artwork: t.artwork || '',
          duration: Number(t.duration) || 0,
          language: detectLanguageLabel(`${t.title} ${t.artist}`, language),
          availability: 'Official Spotify Embed (requires Spotify login/Premium for full track)',
          embedUrl: `https://open.spotify.com/embed/${t.kind || 'track'}/${t.id}?utm_source=generator&theme=0`,
          externalUrl: `https://open.spotify.com/${t.kind || 'track'}/${t.id}`
        }));
        return { items, status: 'ok' };
      }
    } catch {
      // Optional backend function not deployed yet
    }
  }

  logProviderSetupNote('Spotify', 'Catalog search needs the spotify-search Edge Function; direct Spotify links still embed cleanly.');
  return {
    items: [],
    status: 'setup_needed',
    setupNeeded: true
  };
}

export async function searchAudiusProvider({ query, language = 'all' }) {
  const term = applyLanguageTerm(query, language);
  if (!term) return { items: [], status: 'empty' };
  const bases = ['https://discoveryprovider.audius.co/v1', 'https://api.audius.co/v1'];
  let lastErr = null;
  for (const base of bases) {
    try {
      const res = await fetch(`${base}/tracks/search?query=${encodeURIComponent(term)}&limit=18&app_name=isai_mazhai`, {
        headers: { Accept: 'application/json' }
      });
      if (!res.ok) throw new Error(`Audius returned ${res.status}`);
      const json = await res.json();
      if (!Array.isArray(json.data)) throw new Error('Unexpected Audius response');
      const items = json.data.map((t) => ({
        id: `online-audius-${t.id}`,
        audiusId: t.id,
        source: 'audius',
        _isOnline: true,
        _source: 'Audius',
        _audiusBase: base,
        title: decodeHtmlEntities(t.title) || 'Untitled track',
        artist: decodeHtmlEntities(t.user?.name) || 'Audius artist',
        album: t.genre || null,
        artwork: t.artwork?.['480x480'] || t.artwork?.['150x150'] || '',
        duration: Number(t.duration) || 0,
        filename: `${decodeHtmlEntities(t.title) || 'audius-track'}.mp3`,
        storage_path: `${base}/tracks/${encodeURIComponent(t.id)}/stream?app_name=isai_mazhai`,
        language: detectLanguageLabel(`${t.title} ${t.genre} ${t.user?.name}`, language),
        availability: 'Full Stream (Audius)',
        is_downloadable: t.is_downloadable === true,
        is_download_gated: t.is_download_gated === true,
        access: t.access || null,
        download: t.download || null,
        _rawAudius: t
      }));
      return { items, rawTracks: json.data.map((t) => ({ ...t, _audiusBase: base })), status: 'ok' };
    } catch (err) {
      lastErr = err;
    }
  }
  throw lastErr || new Error('Audius is unavailable right now.');
}

export async function searchJamendoProvider({ query, language = 'all' }) {
  const clientId = (import.meta.env.VITE_JAMENDO_CLIENT_ID || '').trim();
  if (!clientId) {
    logProviderSetupNote('Jamendo', 'Requires VITE_JAMENDO_CLIENT_ID in .env.local.');
    return {
      items: [],
      status: 'setup_needed',
      setupNeeded: true
    };
  }
  const term = applyLanguageTerm(query, language);
  if (!term) return { items: [], status: 'empty' };
  const langMeta = getLangMeta(language);
  const params = new URLSearchParams({
    client_id: clientId,
    format: 'json',
    limit: '18',
    search: term,
    audioformat: 'mp32',
    include: 'musicinfo'
  });
  if (langMeta.iso) params.set('lang', langMeta.iso);

  const res = await fetch(`https://api.jamendo.com/v3.0/tracks/?${params.toString()}`);
  if (!res.ok) throw new Error(`Jamendo returned ${res.status}`);
  const data = await res.json();
  if (!Array.isArray(data.results)) throw new Error('Unexpected Jamendo response');

  const items = data.results
    .filter((t) => t.audio)
    .map((t) => ({
      id: `online-jamendo-${t.id}`,
      jamendoId: t.id,
      source: 'jamendo',
      _isOnline: true,
      _source: 'Jamendo',
      title: decodeHtmlEntities(t.name) || 'Untitled track',
      artist: decodeHtmlEntities(t.artist_name) || 'Jamendo artist',
      album: t.album_name || null,
      artwork: t.album_image || t.image || '',
      duration: Number(t.duration) || 0,
      filename: `${decodeHtmlEntities(t.name) || 'jamendo-track'}.mp3`,
      storage_path: t.audio,
      language: detectLanguageLabel(`${t.name} ${t.artist_name} ${t.album_name}`, language),
      availability: 'Full Stream (Jamendo CC)'
    }));

  return { items, status: 'ok' };
}

export async function searchItunesProvider({ query, language = 'all' }) {
  const term = applyLanguageTerm(query, language);
  if (!term) return { items: [], status: 'empty' };
  const params = new URLSearchParams({
    term,
    media: 'music',
    entity: 'song',
    limit: '18',
    country: 'IN'
  });
  const res = await fetch(`https://itunes.apple.com/search?${params.toString()}`);
  if (!res.ok) throw new Error(`iTunes API returned ${res.status}`);
  const data = await res.json();
  if (!Array.isArray(data.results)) throw new Error('Unexpected iTunes response');

  const items = data.results
    .filter((t) => t.trackId && t.previewUrl)
    .map((t) => ({
      id: `online-itunes-${t.trackId}`,
      itunesId: t.trackId,
      source: 'itunes',
      _isOnline: true,
      _source: 'Apple iTunes',
      previewOnly: true,
      title: decodeHtmlEntities(t.trackName) || 'Untitled track',
      artist: decodeHtmlEntities(t.artistName) || 'Apple Music Artist',
      album: decodeHtmlEntities(t.collectionName) || null,
      artwork: t.artworkUrl100 ? t.artworkUrl100.replace('100x100bb', '400x400bb') : '',
      duration: Math.round((Number(t.trackTimeMillis) || 30000) / 1000),
      filename: `${decodeHtmlEntities(t.trackName) || 'preview'}.m4a`,
      storage_path: t.previewUrl,
      language: detectLanguageLabel(`${t.trackName} ${t.collectionName} ${t.primaryGenreName}`, language),
      availability: '30s Official Preview (Apple iTunes)'
    }));

  return { items, status: 'ok' };
}

export async function searchArchiveProvider({ query, language = 'all' }) {
  const term = applyLanguageTerm(query, language);
  if (!term) return { items: [], status: 'empty' };
  const qExpr = `(${term.replace(/[()"]/g, ' ').trim()}) AND mediatype:(audio)`;
  const params = new URLSearchParams({
    q: qExpr,
    'fl[]': 'identifier,title,creator,language',
    rows: '14',
    page: '1',
    output: 'json'
  });
  const res = await fetch(`https://archive.org/advancedsearch.php?${params.toString()}`);
  if (!res.ok) throw new Error(`Internet Archive returned ${res.status}`);
  const data = await res.json();
  const docs = data?.response?.docs || [];

  const items = docs
    .filter((d) => d.identifier)
    .map((d) => {
      const creator = Array.isArray(d.creator) ? d.creator[0] : d.creator;
      const lang = Array.isArray(d.language) ? d.language[0] : d.language;
      return {
        id: `online-archive-${d.identifier}`,
        archiveId: d.identifier,
        source: 'archive',
        _isOnline: true,
        _source: 'Internet Archive',
        title: decodeHtmlEntities(Array.isArray(d.title) ? d.title[0] : d.title) || d.identifier,
        artist: decodeHtmlEntities(creator) || 'Internet Archive',
        album: 'Internet Archive Audio',
        artwork: `https://archive.org/services/img/${encodeURIComponent(d.identifier)}`,
        duration: 0,
        storage_path: '',
        language: detectLanguageLabel(`${lang || ''} ${d.title || ''}`, language),
        availability: 'Free Audio (Internet Archive)'
      };
    });

  return { items, status: 'ok' };
}

export async function resolveArchivePlaybackUrl(archiveId) {
  if (!archiveId) throw new Error('Missing Internet Archive identifier.');
  const res = await fetch(`https://archive.org/metadata/${encodeURIComponent(archiveId)}/files`);
  if (!res.ok) throw new Error(`Archive metadata unavailable (${res.status}).`);
  const json = await res.json();
  const files = Array.isArray(json.result) ? json.result : [];
  const audioFile =
    files.find((f) => /\.mp3$/i.test(f.name || '') && !/_sample|_64kb/i.test(f.name || '')) ||
    files.find((f) => /\.(mp3|ogg|m4a|flac|wav)$/i.test(f.name || ''));
  if (!audioFile?.name) {
    throw new Error('No playable audio stream file found for this Internet Archive item.');
  }
  return `https://archive.org/download/${encodeURIComponent(archiveId)}/${encodeURIComponent(audioFile.name)}`;
}

export async function searchAllProviders({
  query,
  language = 'all',
  provider = 'all',
  supabase
}) {
  const clean = String(query || '').trim();
  if (!clean) return { results: [], warnings: [] };

  const activeProviders = provider === 'all'
    ? ['youtube', 'spotify', 'audius', 'jamendo', 'itunes', 'archive']
    : [provider];

  const tasks = activeProviders.map(async (key) => {
    if (key === 'youtube') return { key, ...(await searchYouTubeProvider({ query: clean, language, type: 'video', supabase })) };
    if (key === 'spotify') return { key, ...(await searchSpotifyProvider({ query: clean, language, supabase })) };
    if (key === 'audius') return { key, ...(await searchAudiusProvider({ query: clean, language })) };
    if (key === 'jamendo') return { key, ...(await searchJamendoProvider({ query: clean, language })) };
    if (key === 'itunes') return { key, ...(await searchItunesProvider({ query: clean, language })) };
    if (key === 'archive') return { key, ...(await searchArchiveProvider({ query: clean, language })) };
    return { key, items: [], status: 'skipped' };
  });

  const settled = await Promise.allSettled(tasks);
  const combined = [];
  const warnings = [];

  settled.forEach((entry, idx) => {
    const key = activeProviders[idx];
    const meta = PROVIDER_META[key];
    if (entry.status === 'fulfilled') {
      const val = entry.value;
      if (Array.isArray(val.items) && val.items.length) {
        combined.push(...val.items);
      }
      if (val.setupNeeded || val.status === 'setup_needed' || val.status === 'missing_key') {
        warnings.push({
          provider: meta?.label || key,
          status: 'setup_needed',
          message: 'setup needed'
        });
      } else if (val.warning) {
        console.warn(`[Providers] ${key}: ${val.warning}`);
      }
    } else {
      console.warn(`[Providers] ${key} failed:`, entry.reason);
      warnings.push({
        provider: meta?.label || key,
        status: 'error',
        message: `${meta?.label || key} search failed (${entry.reason?.message || 'unavailable'}).`
      });
    }
  });

  const ordered = dedupeTracks(combined).sort((a, b) => {
    const pa = PROVIDER_META[a.source]?.priority || 99;
    const pb = PROVIDER_META[b.source]?.priority || 99;
    return pa - pb;
  });

  return { results: ordered, warnings };
}
