const AUDIO_EXT_RE = /\.(mp3|m4a|flac|wav|aac|ogg|opus|webm|mkv|mp4)$/i;
const NOISE_BRACKET_RE = /[\[(]([^)\]]*\b(hd|4k|hq|video\s*song|lyric(?:al)?(?:\s*video)?|official(?:\s*(?:video|audio|lyric))?|full\s*(?:video\s*)?song|masstamilan|tamilwire|isaimini|starmusiq|320\s*kbps|128\s*kbps|audio)\b[^)\]]*)[\])]/gi;
const NOISE_WORD_RE = /\b(official\s+(?:music\s+)?(?:video|audio|lyric(?:al)?)|full\s+(?:video\s+)?song|lyric(?:al)?\s+video|video\s+song|masstamilan(?:\.com|\.dev|\.io)?|starmusiq|tamilwire|isaimini|320\s*kbps|128\s*kbps|ultra\s*hd|4k\s*hd|full\s*hd|hd)\b/gi;

export function cleanTrackTitle(rawTitle = '', existingArtist = '', existingAlbum = '') {
  let base = String(rawTitle || '').trim();
  if (!base) {
    return { title: 'Untitled Track', artist: existingArtist || '', album: existingAlbum || '' };
  }

  base = base
    .replace(AUDIO_EXT_RE, '')
    .replace(/[_]+/g, ' ')
    .replace(NOISE_BRACKET_RE, ' ')
    .replace(NOISE_WORD_RE, ' ')
    .replace(/\(\s*\)|\[\s*\]/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .replace(/^[\s\-–—|•·]+|[\s\-–—|•·]+$/g, '')
    .trim();

  let title = base || String(rawTitle).replace(AUDIO_EXT_RE, '').trim() || 'Untitled Track';
  let guessedArtist = existingArtist ? String(existingArtist).trim() : '';
  let guessedAlbum = existingAlbum ? String(existingAlbum).trim() : '';

  if (title.includes('|')) {
    const parts = title.split('|').map((p) => p.trim()).filter(Boolean);
    if (parts.length >= 2) {
      title = parts[0];
      if (!guessedArtist && parts[1]) guessedArtist = parts[1];
      if (!guessedAlbum && parts[2]) guessedAlbum = parts[2];
    }
  } else {
    const dashParts = title.split(/\s+[-–—]\s+/).map((p) => p.trim()).filter(Boolean);
    if (dashParts.length === 2) {
      const [left, right] = dashParts;
      if (!guessedAlbum && !guessedArtist) {
        if (left.split(/\s+/).length <= 3 && right.split(/\s+/).length >= 2) {
          guessedAlbum = left;
          title = right;
        } else {
          title = left;
          guessedArtist = right;
        }
      } else if (!guessedArtist && right.toLowerCase() !== guessedAlbum.toLowerCase()) {
        title = left;
        guessedArtist = right;
      }
    } else if (dashParts.length >= 3) {
      if (!guessedAlbum) guessedAlbum = dashParts[0];
      title = dashParts[1];
      if (!guessedArtist) guessedArtist = dashParts[2];
    }
  }

  title = title.replace(/\s{2,}/g, ' ').trim();
  return {
    title: title || 'Untitled Track',
    artist: guessedArtist,
    album: guessedAlbum
  };
}

const GRADIENT_STOPS = [
  ['#4F46E5', '#06B6D4'],
  ['#6366F1', '#8B5CF6'],
  ['#0EA5E9', '#22D3EE'],
  ['#EC4899', '#6366F1'],
  ['#14B8A6', '#3B82F6'],
  ['#F59E0B', '#EF4444'],
  ['#8B5CF6', '#EC4899'],
  ['#10B981', '#06B6D4']
];

export function getSongVisualToken(seedText = '') {
  const clean = cleanTrackTitle(seedText || 'Isai Mazhai').title;
  let hash = 0;
  for (let i = 0; i < clean.length; i++) {
    hash = ((hash << 5) - hash) + clean.charCodeAt(i);
    hash |= 0;
  }
  const idx = Math.abs(hash);
  const [c1, c2] = GRADIENT_STOPS[idx % GRADIENT_STOPS.length];

  const words = clean.split(/[\s\-_]+/).filter(Boolean);
  let initials = 'IM';
  if (words.length >= 2) {
    initials = `${Array.from(words[0])[0] || ''}${Array.from(words[1])[0] || ''}`.toUpperCase();
  } else if (words.length === 1) {
    initials = Array.from(words[0]).slice(0, 2).join('').toUpperCase();
  }

  const patternType = idx % 4;
  return { c1, c2, initials, patternType, angle: 120 + (idx % 60) };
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
