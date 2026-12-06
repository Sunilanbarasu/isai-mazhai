import React, { useMemo, useState } from 'react';
import GlobalSearch, { getAudiusDownloadEligibility } from './GlobalSearch.jsx';
import { Tabs } from './components/Primitives.jsx';
import { decodeHtmlEntities } from './providers/musicProviders.js';

export { getAudiusDownloadEligibility };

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

const SECTION_TABS = [
  { value: 'youtube-songs', label: 'YT Songs' },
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
  const [activeSection, setActiveSection] = useState('youtube-songs');
  const [savingIds, setSavingIds] = useState([]);
  const [savedIds, setSavedIds] = useState([]);
  const [notice, setNotice] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  const libraryFingerprints = useMemo(() => {
    const set = new Set();
    librarySongs.forEach(s => {
      if (s?.fingerprint) set.add(s.fingerprint);
    });
    return set;
  }, [librarySongs]);

  function isTrackAlreadySaved(rawTrack) {
    if (!rawTrack?.id) return false;
    return savedIds.includes(rawTrack.id) || libraryFingerprints.has(`audius:${rawTrack.id}`);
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
      setErrorMsg('Please sign in to save tracks to your cloud library.');
      return;
    }

    const eligibility = getAudiusDownloadEligibility(rawTrack);
    if (!eligibility.eligible) {
      setErrorMsg(eligibility.reason);
      return;
    }
    if (isTrackAlreadySaved(rawTrack)) {
      setNotice(`Already in your library: ${decodeHtmlEntities(rawTrack.title) || 'Track'}`);
      return;
    }

    setSavingIds(ids => [...ids, tid]);
    setErrorMsg('');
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
      setErrorMsg('Save failed: ' + (error?.message || error));
    } finally {
      setSavingIds(ids => ids.filter(id => id !== tid));
    }
  }

  async function handlePlay(item) {
    if (!item || !onPlayTrack) return;
    if (currentTrack?.id === item.id && onPauseTrack) {
      onPauseTrack();
      return;
    }
    try {
      setErrorMsg('');
      await onPlayTrack(item);
    } catch (err) {
      setErrorMsg(err?.message || 'Playback failed for this item.');
    }
  }

  if (!open) return null;

  return (
    <div className="im-online-overlay" onMouseDown={e => { if (e.target === e.currentTarget) onClose?.(); }}>
      <section className="im-online-page im-glass" role="dialog" aria-modal="true" aria-label="Online Music">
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
          onChange={setActiveSection}
          ariaLabel="Music providers"
        />

        {errorMsg && <div className="jam-online-error" role="alert">{errorMsg}</div>}
        {notice && <div className="im-online-notice" role="status">{notice}</div>}

        <div className="im-online-results">
          <GlobalSearch
            modalMode
            externalSection={activeSection}
            supabase={supabase}
            songs={librarySongs}
            publicSongs={[]}
            current={currentTrack}
            playing={isPlaying}
            smartQueue={smartQueue}
            onPlaySong={handlePlay}
            onPlayNext={onPlayNext}
            onAddToQueue={onAddToQueue}
            audiusActions={{
              isSaved: isTrackAlreadySaved,
              isSaving: raw => savingIds.includes(raw?.id),
              onSave: saveAudius
            }}
          />
        </div>

        <footer className="im-online-footer">
          YouTube &amp; Spotify use official embedded players &middot; Apple iTunes plays 30s official previews &middot; Audius/Jamendo/Archive stream permitted audio.
        </footer>
      </section>
    </div>
  );
}
