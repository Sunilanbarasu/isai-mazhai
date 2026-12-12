const AUDIO_EXT_RE = /\.(mp3|m4a|flac|wav|aac|ogg|opus|webm|mkv|mkv|mp4)$/i;
const EMOJI_RE = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\uFE0F]/gu;
const NOISE_BRACKET_RE = /[\[(]([^)\]]*\b(hd|4k|hq|video\s*song|lyric(?:al)?(?:\s*video)?|official(?:\s*(?:video|audio|lyric|channel|music))?|full\s*(?:video\s*)?song|shorts?|masstamilan|tamilwire|isaimini|starmusiq|320\s*kbps|128\s*kbps|audio)\b[^)\]]*)[\])]/gi;
const NOISE_WORD_RE = /(?:\b(?:official(?:\s+(?:music\s+)?(?:video|audio|lyric(?:al)?|channel))?|full\s+(?:video\s+)?song|lyric(?:al)?\s+video|video\s+song|video|shorts?|topic|records?|music\s*channel|masstamilan(?:\.com|\.dev|\.io)?|starmusiq|tamilwire|isaimini|320\s*kbps|128\s*kbps|ultra\s*hd|4k\s*hd|full\s*hd|hd)|vevo)\b/gi;
const UNKNOWN_ARTIST_RE = /^(unknown(\s*artist)?|various(\s*artists)?|none|null|na|n\/a|artist)$/i;

export function cleanArtistName(raw = '') {
  if (!raw || typeof raw !== 'string') return '';
  let s = raw
    .replace(EMOJI_RE, ' ')
    .replace(/#[a-z0-9_]+/gi, ' ')
    .replace(NOISE_BRACKET_RE, ' ')
    .replace(NOISE_WORD_RE, ' ')
    .replace(/\s*-\s*topic\b/gi, ' ')
    .replace(/\s+[x×]\s*(?:\.{2,}|\u2026|$).*$/gi, '')
    .replace(/\s+[x×]\s+/gi, ', ')
    .replace(/\.{2,}\s*$/g, '')
    .replace(/\u2026\s*$/g, '')
    .replace(/[|•·]+/g, ', ')
    .replace(/\s*,\s*,+/g, ', ')
    .replace(/^[\s\-–—,:;]+|[\s\-–—,:;]+$/g, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
  if (!s || s.length < 2 || UNKNOWN_ARTIST_RE.test(s) || /^\d+$/.test(s)) return '';
  return s;
}

/**
 * Split raw artist metadata on "/", "&", ",", " feat. ", " ft. ", " x ", ";"
 * cleaning each name with cleanArtistName and returning unique individual artists.
 */
export function parseSongArtists(rawArtist = '', fallbackTitle = '', maxShown = 3) {
  let source = String(rawArtist || '').trim();
  if (!source && fallbackTitle) {
    const cleaned = cleanTrackTitle(fallbackTitle, '');
    source = cleaned.artist || '';
  }
  if (!source) return { artists: [], visible: [], overflow: [], hasMore: false };

  const pre = source
    .replace(EMOJI_RE, ' ')
    .replace(/#[a-z0-9_]+/gi, ' ')
    .replace(NOISE_BRACKET_RE, ' ')
    .replace(/\b(?:featuring|feat\.?|ft\.?)\b/gi, ',')
    .replace(/\s+[x×]\s+/gi, ',');

  const rawParts = pre.split(/[/&,;]+/);
  const seen = new Set();
  const artists = [];

  for (const part of rawParts) {
    const cleanedName = cleanArtistName(part);
    if (!cleanedName) continue;
    const key = cleanedName.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    artists.push(cleanedName);
  }

  return {
    artists,
    visible: artists.slice(0, maxShown),
    overflow: artists.slice(maxShown),
    hasMore: artists.length > maxShown
  };
}

export function formatDisplayName(userOrName, emailArg = '') {
  const isObj = userOrName && typeof userOrName === 'object';
  const meta = isObj ? (userOrName.user_metadata || {}) : {};
  const email = isObj ? (userOrName.email || emailArg || '') : (emailArg || '');
  const raw = isObj
    ? (meta.full_name || meta.name || meta.user_name || meta.preferred_username || '')
    : String(userOrName || '');

  const fallback = String(email || '').split('@')[0]?.trim() || 'Listener';
  let cleaned = String(raw || '').replace(/\s+/g, ' ').trim();
  if (cleaned && cleaned.includes('@') && !cleaned.includes(' ')) {
    cleaned = cleaned.split('@')[0]?.trim() || '';
  }
  if (!cleaned) return fallback;

  // Deduplicate exact repeated halves like "A.Sunil01 A.Sunil01" or "Sunil Kumar Sunil Kumar"
  const tokens = cleaned.split(' ').filter(Boolean);
  if (tokens.length >= 2 && tokens.length % 2 === 0) {
    const mid = tokens.length / 2;
    const firstHalf = tokens.slice(0, mid).join(' ');
    const secondHalf = tokens.slice(mid).join(' ');
    if (firstHalf.toLowerCase() === secondHalf.toLowerCase()) {
      return firstHalf;
    }
  }
  // Deduplicate adjacent identical tokens
  const deduped = [];
  for (const tok of tokens) {
    if (!deduped.length || deduped[deduped.length - 1].toLowerCase() !== tok.toLowerCase()) {
      deduped.push(tok);
    }
  }
  return deduped.join(' ') || fallback;
}

export function cleanAlbumName(raw = '') {
  if (!raw || typeof raw !== 'string') return '';
  let s = raw
    .replace(EMOJI_RE, ' ')
    .replace(/#[a-z0-9_]+/gi, ' ')
    .replace(NOISE_BRACKET_RE, ' ')
    .replace(NOISE_WORD_RE, ' ')
    .replace(/\.{2,}\s*$/g, '')
    .replace(/\s{2,}/g, ' ')
    .replace(/^[\s\-–—|•·]+|[\s\-–—|•·]+$/g, '')
    .trim();
  if (!s || /^(unknown(\s*album)?|none|null)$/i.test(s)) return '';
  return s;
}

export function cleanTrackTitle(rawTitle = '', existingArtist = '', existingAlbum = '') {
  let base = String(rawTitle || '').trim();
  if (!base) {
    return {
      title: 'Untitled Track',
      artist: cleanArtistName(existingArtist),
      album: cleanAlbumName(existingAlbum)
    };
  }

  let guessedArtist = cleanArtistName(existingArtist);
  let guessedAlbum = cleanAlbumName(existingAlbum);

  // Extract trailing artist when emojis separated title from truncated "Artist x..." collab junk
  const emojiCollabMatch = base.match(/^(.+?)\s*[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\uFE0F]+\s+(.+?)\s+[x×]\s*(?:\.{2,}|\u2026|$).*$/u);
  if (emojiCollabMatch && !guessedArtist) {
    guessedArtist = cleanArtistName(emojiCollabMatch[2]);
    base = emojiCollabMatch[1].trim();
  }

  base = base
    .replace(AUDIO_EXT_RE, '')
    .replace(EMOJI_RE, ' ')
    .replace(/#[a-z0-9_]+/gi, ' ')
    .replace(/[_]+/g, ' ')
    .replace(NOISE_BRACKET_RE, ' ')
    .replace(NOISE_WORD_RE, ' ')
    .replace(/\(\s*\)|\[\s*\]/g, ' ')
    .replace(/\s+[x×]\s*(?:\.{2,}|\u2026|$).*$/gi, '')
    .replace(/\.{2,}\s*$/g, '')
    .replace(/\u2026\s*$/g, '')
    .replace(/\s{2,}/g, ' ')
    .replace(/^[\s\-–—|•·]+|[\s\-–—|•·]+$/g, '')
    .trim();

  let title = base || String(rawTitle).replace(AUDIO_EXT_RE, '').trim() || 'Untitled Track';

  if (title.includes('|')) {
    const parts = title.split('|').map((p) => p.trim()).filter(Boolean);
    if (parts.length >= 2) {
      title = parts[0];
      if (!guessedArtist && parts[1]) guessedArtist = cleanArtistName(parts[1]);
      if (!guessedAlbum && parts[2]) guessedAlbum = cleanAlbumName(parts[2]);
    }
  } else {
    const featMatch = title.match(/\b(?:feat\.?|ft\.?|featuring)\s+(.+)$/i);
    if (featMatch && !guessedArtist) {
      guessedArtist = cleanArtistName(featMatch[1]);
      title = title.slice(0, featMatch.index).trim();
    }
    const dashParts = title.split(/\s+[-–—]\s+/).map((p) => p.trim()).filter(Boolean);
    if (dashParts.length === 2) {
      const [left, right] = dashParts;
      if (!guessedAlbum && !guessedArtist) {
        if (left.split(/\s+/).length <= 3 && right.split(/\s+/).length >= 2) {
          guessedAlbum = cleanAlbumName(left);
          title = right;
        } else {
          title = left;
          guessedArtist = cleanArtistName(right);
        }
      } else if (!guessedArtist && right.toLowerCase() !== guessedAlbum.toLowerCase()) {
        title = left;
        guessedArtist = cleanArtistName(right);
      }
    } else if (dashParts.length >= 3) {
      if (!guessedAlbum) guessedAlbum = cleanAlbumName(dashParts[0]);
      title = dashParts[1];
      if (!guessedArtist) guessedArtist = cleanArtistName(dashParts[2]);
    } else {
      // Handle "Movie Song Name Artist1, Artist2" tail comma lists when artist missing
      const commaList = title.match(/^(.+?)\s+([A-Z][a-zA-Z.]+(?:\s+[A-Z][a-zA-Z.]+)?,\s*[A-Z][a-zA-Z.\s,]+)$/);
      if (commaList && !guessedArtist) {
        title = commaList[1].trim();
        guessedArtist = cleanArtistName(commaList[2]);
      }
    }
  }

  title = title
    .replace(/\s+[x×]\s+/gi, ' \u00d7 ')
    .replace(/^[\s\-–—,:;|•·]+|[\s\-–—,:;|•·]+$/g, '')
    .replace(/\s{2,}/g, ' ')
    .trim();

  return {
    title: title || 'Untitled Track',
    artist: cleanArtistName(guessedArtist),
    album: cleanAlbumName(guessedAlbum)
  };
}

const GRADIENT_STOPS = [
  ['#2E1065', '#7C3AED', '#FF3B7F'],
  ['#3B0764', '#C026D3', '#FFB84D'],
  ['#1E1B4B', '#4F46E5', '#39D7E8'],
  ['#4C0519', '#E11D48', '#F59E0B'],
  ['#130D2E', '#6D28D9', '#EC4899'],
  ['#17153B', '#9333EA', '#FB7185']
];

export function getSongVisualToken(seedText = '') {
  const clean = cleanTrackTitle(seedText || 'Isai Mazhai').title;
  let hash = 0;
  for (let i = 0; i < clean.length; i++) {
    hash = ((hash << 5) - hash) + clean.charCodeAt(i);
    hash |= 0;
  }
  const idx = Math.abs(hash);
  const [c1, c2, c3] = GRADIENT_STOPS[idx % GRADIENT_STOPS.length];

  const patternType = idx % 6;
  return { c1, c2, c3, patternType, angle: 128 + (idx % 48) };
}

const ITUNES_CACHE_KEY = 'im-itunes-cover-cache-v1';
const ITUNES_BREAKER_KEY = 'im-itunes-cover-breaker-v1';
const ITUNES_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const ITUNES_CIRCUIT_COOLDOWN_MS = 10 * 60 * 1000;
const ITUNES_MAX_CONSECUTIVE_FAILS = 3;
const ITUNES_MAX_CACHE_ENTRIES = 550;
const ITUNES_MIN_SCORE = 0.46;
const STOP_WORDS = new Set([
  'the', 'a', 'an', 'of', 'in', 'on', 'at', 'to', 'for', 'and', 'or', 'from',
  'feat', 'ft', 'featuring', 'with', 'song', 'video', 'audio', 'full', 'official',
  'lyrical', 'lyric', 'lyrics', 'hd', '4k', 'tamil', 'telugu', 'hindi', 'malayalam',
  'kannada', 'version', 'ost', 'bgm'
]);

const memCoverCache = new Map();
let memCoverLoaded = false;
const inflightCovers = new Map();
const fetchQueue = [];
let activeCoverFetches = 0;
let backoffUntilTs = 0;
let consecutiveErrors = 0;

function readStorageCache() {
  if (memCoverLoaded) return;
  memCoverLoaded = true;
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    const raw = window.localStorage.getItem(ITUNES_CACHE_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw);
    const now = Date.now();
    for (const [k, v] of Object.entries(parsed || {})) {
      if (v && typeof v.ts === 'number' && now - v.ts < ITUNES_TTL_MS) {
        memCoverCache.set(k, v);
      }
    }
  } catch {}
}

function writeStorageCache() {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    if (memCoverCache.size > ITUNES_MAX_CACHE_ENTRIES) {
      const entries = [...memCoverCache.entries()].sort((a, b) => (a[1]?.ts || 0) - (b[1]?.ts || 0));
      const drop = entries.length - ITUNES_MAX_CACHE_ENTRIES;
      for (let i = 0; i < drop; i++) memCoverCache.delete(entries[i][0]);
    }
    const obj = Object.fromEntries(memCoverCache.entries());
    window.localStorage.setItem(ITUNES_CACHE_KEY, JSON.stringify(obj));
  } catch {}
}

function normMatchTokens(text = '') {
  return String(text || '')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter(w => w.length > 1 && !STOP_WORDS.has(w));
}

function tokenOverlapScore(queryStr, targetStr) {
  const qTokens = normMatchTokens(queryStr);
  const tTokens = normMatchTokens(targetStr);
  if (!qTokens.length || !tTokens.length) return 0;
  const qSet = new Set(qTokens);
  const tSet = new Set(tTokens);
  let hits = 0;
  for (const t of qSet) {
    if (tSet.has(t)) hits++;
  }
  const union = new Set([...qSet, ...tSet]).size;
  const containment = hits / Math.min(qSet.size, tSet.size);
  const jaccard = hits / union;
  const qJoin = qTokens.join(' ');
  const tJoin = tTokens.join(' ');
  const subBonus = qJoin.length >= 4 && tJoin.includes(qJoin) ? 0.16 : 0;
  return Math.min(1, containment * 0.55 + jaccard * 0.45 + subBonus);
}

export function scoreCoverMatch(trackTitle = '', trackArtist = '', candidate = {}) {
  const candTitle = String(candidate.trackName || candidate.collectionName || '');
  const candArtist = String(candidate.artistName || '');
  const candAlbum = String(candidate.collectionName || '');
  if (!candTitle || !candidate.artworkUrl100) return { score: 0, artworkUrl: '' };

  const titleScore = tokenOverlapScore(trackTitle, candTitle);
  const artistScore = trackArtist ? tokenOverlapScore(trackArtist, `${candArtist} ${candAlbum}`) : 0;
  const reverseCheck = !trackArtist ? tokenOverlapScore(trackTitle, `${candTitle} ${candAlbum}`) : 0;

  let score = titleScore;
  if (trackArtist) {
    score = titleScore * 0.72 + artistScore * 0.28;
    if (titleScore < 0.25) score *= 0.45;
  } else {
    score = Math.max(titleScore, reverseCheck * 0.9);
  }

  const art = String(candidate.artworkUrl100 || '').replace(/\/\d+x\d+bb\./i, '/600x600bb.');
  return { score: Number(score.toFixed(3)), artworkUrl: art };
}

export function getCoverCacheKey(track = {}) {
  if (!track) return '';
  if (track.id !== undefined && track.id !== null && String(track.id).trim()) {
    return `id:${String(track.id).trim()}`;
  }
  const cleaned = cleanTrackTitle(track.title || track.filename || '', track.artist || '');
  return `txt:${cleaned.title.toLowerCase()}|${cleaned.artist.toLowerCase()}`;
}

export function getCachedTrackArtwork(track = {}) {
  if (!track) return '';
  if (track.artwork) return track.artwork;
  readStorageCache();
  const key = getCoverCacheKey(track);
  if (!key) return '';
  const hit = memCoverCache.get(key);
  if (!hit || Date.now() - hit.ts >= ITUNES_TTL_MS) return '';
  return hit.url || '';
}

export function cleanItunesLookupQuery(rawTitle = '', rawArtist = '') {
  const cleaned = cleanTrackTitle(rawTitle, rawArtist);
  const stripExtras = (val = '') => String(val || '')
    .replace(/[\[(][^)\]]*[\])]/g, ' ')
    .replace(/\{[^}]*\}/g, ' ')
    .replace(EMOJI_RE, ' ')
    .replace(/\b(video\s*song|lyric(?:al)?(?:\s*video)?|official(?:\s*(?:video|audio|lyric|channel|music))?|hd|4k|hq)\b/gi, ' ')
    .replace(/[/&|\-–—]+/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim();

  const titlePart = stripExtras(cleaned.title);
  const firstArtist = stripExtras((cleaned.artist || '').split(',')[0] || '');
  const combined = [titlePart, firstArtist].filter(Boolean).join(' ').replace(/\s{2,}/g, ' ').trim();
  return {
    term: combined,
    title: titlePart,
    artist: firstArtist
  };
}

function isCoverCircuitOpen() {
  const now = Date.now();
  if (backoffUntilTs > now) return true;
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      const savedUntil = Number(window.localStorage.getItem(ITUNES_BREAKER_KEY) || 0);
      if (savedUntil > now) {
        backoffUntilTs = savedUntil;
        return true;
      }
    } catch {}
  }
  return false;
}

function recordCoverFailure() {
  consecutiveErrors += 1;
  if (consecutiveErrors >= ITUNES_MAX_CONSECUTIVE_FAILS) {
    backoffUntilTs = Date.now() + ITUNES_CIRCUIT_COOLDOWN_MS;
    if (typeof window !== 'undefined' && window.localStorage) {
      try { window.localStorage.setItem(ITUNES_BREAKER_KEY, String(backoffUntilTs)); } catch {}
    }
  }
}

function resetCoverFailures() {
  consecutiveErrors = 0;
  backoffUntilTs = 0;
  if (typeof window !== 'undefined' && window.localStorage) {
    try { window.localStorage.removeItem(ITUNES_BREAKER_KEY); } catch {}
  }
}

function drainCoverQueue() {
  if (activeCoverFetches >= 2 || !fetchQueue.length) return;
  if (isCoverCircuitOpen()) {
    // Reject queued jobs silently so callers fall back to SVG artwork
    while (fetchQueue.length) {
      const dropped = fetchQueue.shift();
      dropped?.resolve?.('');
    }
    return;
  }
  const job = fetchQueue.shift();
  if (!job) return;
  activeCoverFetches++;
  job.run()
    .catch(() => '')
    .finally(() => {
      activeCoverFetches = Math.max(0, activeCoverFetches - 1);
      drainCoverQueue();
    });
}

export async function lookupItunesCover(track = {}) {
  if (!track || typeof fetch !== 'function') return '';
  if (track.artwork) return track.artwork;
  if (isCoverCircuitOpen()) return '';
  readStorageCache();
  const cacheKey = getCoverCacheKey(track);
  if (!cacheKey) return '';

  const cached = memCoverCache.get(cacheKey);
  if (cached && Date.now() - cached.ts < ITUNES_TTL_MS) {
    return cached.url || '';
  }
  if (inflightCovers.has(cacheKey)) {
    return inflightCovers.get(cacheKey);
  }

  const q = cleanItunesLookupQuery(track.title || track.filename || '', track.artist || '');
  if (!q.term || q.term.length < 3 || /^untitled/i.test(q.term)) {
    memCoverCache.set(cacheKey, { url: '', noMatch: true, ts: Date.now() });
    writeStorageCache();
    return '';
  }

  const p = new Promise((resolve) => {
    fetchQueue.push({
      resolve,
      run: async () => {
        try {
          if (isCoverCircuitOpen()) {
            resolve('');
            return;
          }
          const params = new URLSearchParams({
            term: q.term,
            country: 'IN',
            entity: 'song',
            limit: '6'
          });
          const res = await fetch(`/api/itunes?${params.toString()}`);
          if (!res.ok) {
            if (res.status === 429 || res.status >= 500) {
              recordCoverFailure();
            } else {
              memCoverCache.set(cacheKey, { url: '', noMatch: true, ts: Date.now() });
              writeStorageCache();
            }
            resolve('');
            return;
          }
          resetCoverFailures();
          const json = await res.json();
          const results = Array.isArray(json?.results) ? json.results : [];
          let best = { score: 0, artworkUrl: '' };
          for (const cand of results) {
            const scored = scoreCoverMatch(q.title, q.artist, cand);
            if (scored.score > best.score) best = scored;
          }
          const matchedUrl = best.score >= ITUNES_MIN_SCORE ? best.artworkUrl : '';
          memCoverCache.set(cacheKey, {
            url: matchedUrl,
            noMatch: !matchedUrl,
            ts: Date.now()
          });
          writeStorageCache();
          resolve(matchedUrl);
        } catch {
          recordCoverFailure();
          resolve('');
        } finally {
          inflightCovers.delete(cacheKey);
        }
      }
    });
    drainCoverQueue();
  });

  inflightCovers.set(cacheKey, p);
  return p;
}

export function hasTamilScript(text = '') {
  return /[\u0B80-\u0BFF]/.test(String(text || ''));
}

const TAMIL_VOWELS = {
  '\u0B85': 'a', '\u0B86': 'aa', '\u0B87': 'i', '\u0B88': 'ee',
  '\u0B89': 'u', '\u0B8A': 'oo', '\u0B8E': 'e', '\u0B8F': 'ae',
  '\u0B90': 'ai', '\u0B92': 'o', '\u0B93': 'oa', '\u0B94': 'au',
  '\u0B83': 'ak'
};

const TAMIL_CONS = {
  '\u0B95': 'k', '\u0B99': 'ng', '\u0B9A': 'ch', '\u0B9E': 'nj',
  '\u0B9F': 't', '\u0BA3': 'n', '\u0BA4': 'th', '\u0BA8': 'n',
  '\u0BA9': 'n', '\u0BAA': 'p', '\u0BAE': 'm', '\u0BAF': 'y',
  '\u0BB0': 'r', '\u0BB1': 'r', '\u0BB2': 'l', '\u0BB3': 'l',
  '\u0BB4': 'zh', '\u0BB5': 'v', '\u0B9C': 'j', '\u0BB7': 'sh',
  '\u0BB8': 's', '\u0BB9': 'h'
};

const TAMIL_MARKS = {
  '\u0BBE': 'aa', '\u0BBF': 'i', '\u0BC0': 'ee', '\u0BC1': 'u',
  '\u0BC2': 'oo', '\u0BC6': 'e', '\u0BC7': 'ae', '\u0BC8': 'ai',
  '\u0BCA': 'o', '\u0BCB': 'oa', '\u0BCC': 'au', '\u0BCD': ''
};

export function transliterateTamilToLatin(text = '') {
  const chars = Array.from(String(text || ''));
  let out = '';
  for (let i = 0; i < chars.length; i++) {
    const ch = chars[i];
    if (TAMIL_VOWELS[ch]) {
      out += TAMIL_VOWELS[ch];
      continue;
    }
    if (TAMIL_CONS[ch]) {
      const next = chars[i + 1];
      if (next !== undefined && Object.prototype.hasOwnProperty.call(TAMIL_MARKS, next)) {
        out += TAMIL_CONS[ch] + TAMIL_MARKS[next];
        i++;
      } else {
        out += `${TAMIL_CONS[ch]}a`;
      }
      continue;
    }
    out += ch;
  }
  return out;
}

export function parseLrcLyrics(lyrics = '') {
  const lines = String(lyrics || '').split(/\r?\n/);
  const timed = [];
  const LRC_RE = /^\[(\d{1,2}):(\d{2})(?:\.(\d{1,3}))?\]\s*(.*)$/;
  for (const line of lines) {
    const m = line.match(LRC_RE);
    if (m) {
      const mins = Number(m[1] || 0);
      const secs = Number(m[2] || 0);
      const ms = Number(String(m[3] || '0').padEnd(3, '0'));
      timed.push({ time: mins * 60 + secs + ms / 1000, text: m[4] || '' });
    }
  }
  if (timed.length >= 2) {
    return { isSynced: true, lines: timed.sort((a, b) => a.time - b.time) };
  }
  return { isSynced: false, lines: [] };
}

function decodeId3Text(bytes, encoding) {
  if (!bytes || !bytes.length) return '';
  try {
    if (encoding === 1 || encoding === 2) {
      const decoder = new TextDecoder(encoding === 1 ? 'utf-16' : 'utf-16be');
      return decoder.decode(bytes).replace(/\u0000+$/g, '').trim();
    }
    const decoder = new TextDecoder(encoding === 3 ? 'utf-8' : 'iso-8859-1');
    return decoder.decode(bytes).replace(/\u0000+$/g, '').trim();
  } catch {
    return '';
  }
}

export async function extractId3FromFile(file) {
  const empty = { title: '', artist: '', album: '', artworkDataUrl: '' };
  if (!file || typeof file.slice !== 'function') return empty;
  try {
    const headerBuf = await file.slice(0, 10).arrayBuffer();
    if (headerBuf.byteLength < 10) return empty;
    const hView = new DataView(headerBuf);
    if (
      hView.getUint8(0) !== 0x49 ||
      hView.getUint8(1) !== 0x44 ||
      hView.getUint8(2) !== 0x33
    ) {
      return empty;
    }

    const version = hView.getUint8(3);
    if (version < 3 || version > 4) return empty;

    const tagSize =
      ((hView.getUint8(6) & 0x7f) << 21) |
      ((hView.getUint8(7) & 0x7f) << 14) |
      ((hView.getUint8(8) & 0x7f) << 7) |
      (hView.getUint8(9) & 0x7f);

    const readCap = Math.min(tagSize + 10, 1024 * 1024);
    const buf = await file.slice(10, readCap).arrayBuffer();
    const bytes = new Uint8Array(buf);
    const view = new DataView(buf);

    let offset = 0;
    const result = { title: '', artist: '', album: '', artworkDataUrl: '' };

    while (offset + 10 <= bytes.length) {
      const frameId = String.fromCharCode(
        bytes[offset],
        bytes[offset + 1],
        bytes[offset + 2],
        bytes[offset + 3]
      );
      if (!/^[A-Z0-9]{4}$/.test(frameId)) break;

      const frameSize = version === 4
        ? ((bytes[offset + 4] & 0x7f) << 21) |
          ((bytes[offset + 5] & 0x7f) << 14) |
          ((bytes[offset + 6] & 0x7f) << 7) |
          (bytes[offset + 7] & 0x7f)
        : view.getUint32(offset + 4);

      if (frameSize <= 0 || offset + 10 + frameSize > bytes.length) break;
      const frameData = bytes.subarray(offset + 10, offset + 10 + frameSize);

      if (frameId === 'TIT2' && !result.title) {
        result.title = decodeId3Text(frameData.subarray(1), frameData[0]);
      } else if (frameId === 'TPE1' && !result.artist) {
        result.artist = decodeId3Text(frameData.subarray(1), frameData[0]);
      } else if (frameId === 'TALB' && !result.album) {
        result.album = decodeId3Text(frameData.subarray(1), frameData[0]);
      } else if (frameId === 'APIC' && !result.artworkDataUrl && frameSize < 600 * 1024) {
        const encoding = frameData[0];
        let p = 1;
        while (p < frameData.length && frameData[p] !== 0) p++;
        const mime = decodeId3Text(frameData.subarray(1, p), 0) || 'image/jpeg';
        p += 2; // skip null terminator + picture type byte
        if (encoding === 1 || encoding === 2) {
          while (p + 1 < frameData.length && !(frameData[p] === 0 && frameData[p + 1] === 0)) {
            p += 2;
          }
          p += 2;
        } else {
          while (p < frameData.length && frameData[p] !== 0) p++;
          p += 1;
        }
        if (p < frameData.length) {
          const imgBytes = frameData.subarray(p);
          const blob = new Blob([imgBytes], { type: mime });
          result.artworkDataUrl = await new Promise((resolve) => {
            const reader = new FileReader();
            reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
            reader.onerror = () => resolve('');
            reader.readAsDataURL(blob);
          });
        }
      }

      offset += 10 + frameSize;
    }

    return result;
  } catch {
    return empty;
  }
}

const LOCAL_ART_CACHE = 'isai-mazhai-id3-art-v1';

export async function cacheLocalTrackArtwork(songId, dataUrl) {
  if (!songId || !dataUrl || typeof caches === 'undefined') return;
  try {
    const res = await fetch(dataUrl);
    const blob = await res.blob();
    const cache = await caches.open(LOCAL_ART_CACHE);
    await cache.put(`/__local_art__/${encodeURIComponent(songId)}`, new Response(blob, {
      headers: { 'Content-Type': blob.type || 'image/jpeg' }
    }));
  } catch {
    // Ignore cache quota or unsupported Data URL errors
  }
}

export async function loadLocalArtworkUrlMap(songIds = []) {
  if (typeof caches === 'undefined' || !songIds.length) return {};
  try {
    const cache = await caches.open(LOCAL_ART_CACHE);
    const entries = await Promise.all(
      songIds.map(async (id) => {
        const match = await cache.match(`/__local_art__/${encodeURIComponent(id)}`);
        if (!match) return null;
        const blob = await match.blob();
        return [id, URL.createObjectURL(blob)];
      })
    );
    return Object.fromEntries(entries.filter(Boolean));
  } catch {
    return {};
  }
}
