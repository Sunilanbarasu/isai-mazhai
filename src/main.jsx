import React, {Suspense, lazy, useEffect, useMemo, useRef, useState} from 'react';
import {createPortal} from 'react-dom';
import {createRoot} from 'react-dom/client';
import {createClient} from '@supabase/supabase-js';
import {
  Cloud, CloudUpload, Heart, LogOut, Music2, Pause, Play, Plus,
  Search, SkipBack, SkipForward, Trash2, Upload, X, Pencil,
  RotateCcw, MoreHorizontal, ListMusic, Clock, ArrowUpDown,
  FileEdit, Trash, Shuffle, Repeat, Repeat1, ChevronUp, ChevronDown, ChevronRight,
  Volume2, VolumeX, Download, Home, Compass, User, LayoutGrid, List,
  Maximize2, Keyboard, PanelLeftClose, PanelLeftOpen, GripVertical,
  CheckCircle2, AlertCircle, Info, Sparkles, SlidersHorizontal, BarChart3,
  FolderOpen, Radio, Users, Share2, Lock, FolderInput, ListPlus,
  Copy, Folder, FolderPlus, FolderMinus, HardDriveDownload, Link2, ListStart
} from 'lucide-react';
import './design-tokens.css';
import './style.css';
import {
  ACCENT_PRESETS, DEFAULT_PREFS, loadStoredPrefs, saveStoredPrefs,
  extractArtworkPalette, getFallbackPalette, SkeletonRows, EmptyState,
  BrandLogo, TrackArtwork, LazyErrorBoundary, PlayerErrorBoundary,
  formatDuration, formatShortDate
} from './UiKit.jsx';
import { SongRow, VirtualSongList } from './components/SongRow.jsx';
import NativeAd from './components/NativeAd.jsx';
import BannerAd from './components/BannerAd.jsx';
import { EqualizerBars } from './components/Primitives.jsx';
import { ADS_ENABLED } from './config/ads.js';
import { loadSitewideAds } from './utils/loadAds.js';
import {
  cleanTrackTitle, extractId3FromFile, cacheLocalTrackArtwork, loadLocalArtworkUrlMap,
  getCachedTrackArtwork, lookupItunesCover, formatDisplayName, parseSongArtists
} from './utils/metadata.js';
import {
  setMotionHubMode, setFpsDowngradeHandler, isLowSpecDevice,
  useMotion, triggerFlyToQueue, mountGlobalMotionInteractions,
  navigateWithTransition, observeScrollReveals,
  prefersReducedMotion, getDefaultMotionIntensity
} from './utils/motion.js';
import { publishPlaybackTime, getPlaybackTime, usePlaybackTime } from './utils/playbackClock.js';
import { resolveArchivePlaybackUrl } from './providers/musicProviders.js';
import {
  splitAccessibleSongs, isSongFavouritedByUser, getSongsForView, getLibraryCounts
} from './utils/libraryCounts.js';
import {
  computeContextMenuPosition, removeUnreferencedStorageObjects, buildSongShareUrl
} from './utils/contextMenuUtils.js';

function formatTime(value) {
  if (!Number.isFinite(value)) return '0:00';
  const mins = Math.floor(value / 60);
  const secs = Math.floor(value % 60);
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

function MiniPlayerProgress({ duration, playing, isOffMotion, onSeek }) {
  const time = usePlaybackTime(true);
  const ratio = duration > 0 ? Math.min(1, Math.max(0, time / duration)) : 0;
  return (
    <>
      <span
        className="im-mini-top-progress"
        style={{ '--mini-scale': ratio }}
        aria-hidden="true"
      />
      <div className="im-mini-bar">
        <span>{formatTime(time)}</span>
        <div className="im-mini-seek-wrap">
          {playing && !isOffMotion && <EqualizerBars playing={playing} size="sm" className="im-mini-wave" />}
          <input
            aria-label="Seek song"
            type="range"
            min="0"
            max={duration || 0}
            step="0.1"
            value={Math.min(time, duration || 0)}
            onChange={(e) => onSeek(Number(e.target.value))}
          />
        </div>
        <span>{formatTime(duration)}</span>
      </div>
    </>
  );
}

function LaunchSplash({open,onSkip}){
  if(!open)return null;
  return (
    <div className="im-splash-screen" onClick={onSkip} role="presentation" title="Click to skip">
      <div className="im-splash-rain" aria-hidden="true">
        <i/><i/><i/><i/><i/><i/>
      </div>
      <div className="im-splash-inner">
        <BrandLogo size={64} animated className="im-splash-logo"/>
        <div className="im-splash-wordmark">
          <strong>{'\u0B87\u0B9A\u0BC8 \u0BAE\u0BB4\u0BC8'}</strong>
          <small>ISAI MAZHAI</small>
        </div>
      </div>
    </div>
  );
}

const HomeDashboard = lazy(() => import('./HomeDashboard.jsx'));
const GlobalSearch = lazy(() => import('./GlobalSearch.jsx'));
const JamRooms = lazy(() => import('./JamRooms.jsx'));
const OnlineMusic = lazy(() => import('./OnlineMusic.jsx'));
const NowPlayingOverlay = lazy(() => import('./NowPlayingOverlay.jsx'));
const CommandPalette = lazy(() => import('./components/CommandPalette.jsx'));
const WrappedStats = lazy(() => import('./components/WrappedStats.jsx'));
const QRCodeSVG = lazy(() => import('qrcode.react').then(m => ({ default: m.QRCodeSVG })));

const preloadChunk = (loader) => { try { loader(); } catch {} };

const env = import.meta.env;
const supabase = env.VITE_SUPABASE_URL && env.VITE_SUPABASE_ANON_KEY
  ? createClient(env.VITE_SUPABASE_URL, env.VITE_SUPABASE_ANON_KEY, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, storage: window.localStorage } })
  : null;

function readCachedSupabaseSession() {
  if (!supabase || typeof window === 'undefined' || !window.localStorage) return null;
  try {
    for (let i = 0; i < window.localStorage.length; i++) {
      const k = window.localStorage.key(i);
      if (!k || !k.startsWith('sb-') || !k.endsWith('-auth-token')) continue;
      const raw = window.localStorage.getItem(k);
      if (!raw) continue;
      const parsed = JSON.parse(raw);
      const candidate = parsed?.currentSession || parsed;
      if (
        candidate &&
        typeof candidate.access_token === 'string' &&
        candidate.user &&
        typeof candidate.user.id === 'string'
      ) {
        return candidate;
      }
    }
  } catch {}
  return null;
}

class RootErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, message: '' };
  }
  static getDerivedStateFromError(error) {
    return { hasError: true, message: error?.message || 'Unexpected startup error.' };
  }
  render() {
    if (this.state.hasError) {
      return (
        <div className="im-boot-shell" role="alert">
          <BrandLogo size={64} />
          <strong className="im-boot-title">Something went wrong</strong>
          <small className="im-boot-msg">{this.state.message}</small>
          <div className="im-boot-actions">
            <button type="button" className="im-boot-btn" onClick={() => window.location.reload()}>
              Reload App
            </button>
            <button
              type="button"
              className="im-boot-btn im-boot-btn-secondary"
              onClick={() => {
                try {
                  if (typeof window.__imClearAndReload === 'function') {
                    window.__imClearAndReload();
                    return;
                  }
                } catch {}
                window.location.reload();
              }}
            >
              Clear Cache
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

const audioTypes = new Set(['mp3','m4a','aac','wav','flac','ogg','opus']);
const extOf = n => (n.split('.').pop() || '').toLowerCase();
const titleOf = n => n.replace(/\.[^.]+$/,'').replace(/[_-]+/g,' ').trim();

const OFFLINE_AUDIO_CACHE = 'isai-mazhai-offline-audio-v1';

async function cacheOfflineAudio(songId, blob) {
  if (!songId || !blob || typeof caches === 'undefined') return false;
  try {
    const cache = await caches.open(OFFLINE_AUDIO_CACHE);
    const key = `/__offline_audio__/${encodeURIComponent(songId)}`;
    await cache.put(key, new Response(blob, {
      headers: { 'Content-Type': blob.type || 'audio/mpeg' }
    }));
    return true;
  } catch (err) {
    console.warn('Offline audio cache write skipped:', err);
    return false;
  }
}

async function getOfflineAudioBlob(songId) {
  if (!songId || typeof caches === 'undefined') return null;
  try {
    const cache = await caches.open(OFFLINE_AUDIO_CACHE);
    const key = `/__offline_audio__/${encodeURIComponent(songId)}`;
    const match = await cache.match(key);
    return match ? await match.blob() : null;
  } catch {
    return null;
  }
}

let ytApiPromise = null;
function loadYouTubeIframeApi() {
  if (typeof window === 'undefined') return Promise.reject(new Error('Window unavailable'));
  if (window.YT && window.YT.Player) return Promise.resolve(window.YT);
  if (ytApiPromise) return ytApiPromise;
  ytApiPromise = new Promise((resolve, reject) => {
    const prevReady = window.onYouTubeIframeAPIReady;
    const timeout = setTimeout(() => {
      ytApiPromise = null;
      reject(new Error('YouTube IFrame API timed out.'));
    }, 15000);
    window.onYouTubeIframeAPIReady = () => {
      clearTimeout(timeout);
      if (typeof prevReady === 'function') {
        try { prevReady(); } catch {}
      }
      resolve(window.YT);
    };
    const existing = document.querySelector('script[src="https://www.youtube.com/iframe_api"]');
    if (!existing) {
      const tag = document.createElement('script');
      tag.src = 'https://www.youtube.com/iframe_api';
      tag.async = true;
      tag.onerror = () => {
        clearTimeout(timeout);
        ytApiPromise = null;
        reject(new Error('Could not load YouTube IFrame Player API.'));
      };
      document.head.appendChild(tag);
    }
  });
  return ytApiPromise;
}

function getTrackSource(item) {
  if (!item) return 'personal';
  if (item.source === 'youtube' || item.youtubeId || String(item.id || '').startsWith('online-youtube-')) {
    return 'youtube';
  }
  if (item.source === 'spotify' || item.spotifyId || String(item.id || '').startsWith('online-spotify-')) {
    return 'spotify';
  }
  if (item.source === 'audius' || item.audiusId || item._source === 'Audius' || String(item.id || '').startsWith('online-audius-')) {
    return 'audius';
  }
  if (item.source === 'jamendo' || item.jamendoId || String(item.id || '').startsWith('online-jamendo-')) {
    return 'jamendo';
  }
  if (item.source === 'itunes' || item.itunesId || String(item.id || '').startsWith('online-itunes-')) {
    return 'itunes';
  }
  if (item.source === 'archive' || item.archiveId || String(item.id || '').startsWith('online-archive-')) {
    return 'archive';
  }
  if (item.source === 'global' || item._isPublic) {
    return 'global';
  }
  return 'personal';
}

function normalizeQueueItem(item) {
  if (!item) return null;
  const source = getTrackSource(item);
  const labelMap = {
    youtube: item.isPlaylist ? 'YouTube Playlist' : 'YouTube',
    spotify: 'Spotify',
    audius: 'Audius',
    jamendo: 'Jamendo',
    itunes: 'Apple iTunes',
    archive: 'Internet Archive',
    global: 'Global',
    personal: 'Library'
  };
  return {
    ...item,
    id: item.id || `${source}-${item.youtubeId || item.spotifyId || item.audiusId || item.jamendoId || item.itunesId || item.archiveId || crypto.randomUUID()}`,
    source,
    title: item.title || item.filename || 'Untitled track',
    artist: item.artist || (source === 'youtube' ? 'YouTube' : source === 'spotify' ? 'Spotify' : source === 'audius' ? 'Audius artist' : ''),
    artwork: item.artwork || '',
    _isOnline: ['youtube', 'spotify', 'audius', 'jamendo', 'itunes', 'archive'].includes(source) || !!item._isOnline,
    _isPublic: source === 'global' || !!item._isPublic,
    _source: item._source || labelMap[source] || 'Library'
  };
}

function getSourceBadgeLabel(item) {
  const source = getTrackSource(item);
  if (source === 'youtube') return item?.isPlaylist ? 'YouTube Playlist' : 'YouTube';
  if (source === 'spotify') return 'Spotify';
  if (source === 'audius') return 'Audius';
  if (source === 'jamendo') return 'Jamendo';
  if (source === 'itunes') return 'iTunes';
  if (source === 'archive') return 'Archive';
  if (source === 'global') return 'Global';
  return 'Library';
}

const EQ_BAND_FREQS = [32, 64, 125, 250, 500, 1000, 2000, 4000, 8000, 16000];
const EQ_BAND_LABELS = ['31', '62', '125', '250', '500', '1k', '2k', '4k', '8k', '16k'];
const EQ_PRESETS = {
  Flat: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  'Bass Boost': [8, 7, 5, 2, 0, 0, 0, 1, 2, 2],
  'Vocal Clear': [-3, -2, 0, 2, 4, 5, 4, 2, 1, 0],
  Melody: [2, 3, 2, 0, 1, 2, 3, 4, 3, 2],
  'Late Night': [4, 3, 1, -1, 0, 1, 0, -2, -3, -4],
  'Tamil Beats': [7, 6, 4, 1, -1, 1, 3, 4, 5, 4],
  Electronic: [6, 5, 2, 0, -2, 1, 2, 4, 5, 6]
};

function App(){

  const initialCachedSessionRef=useRef(undefined);
  if(initialCachedSessionRef.current===undefined){
    initialCachedSessionRef.current=readCachedSupabaseSession();
  }

  const [session,setSession]=useState(()=>initialCachedSessionRef.current);

  const loadedLibraryUidRef=useRef(null);

  const [mobileNavOpen,setMobileNavOpen]=useState(false);

  const [isMobileDrawerViewport,setIsMobileDrawerViewport]=useState(()=>{
    if(typeof window==='undefined'||typeof window.matchMedia!=='function')return false;
    return window.matchMedia('(max-width: 860px)').matches;
  });

  const [jamOpen,setJamOpen]=useState(false);

  const [onlineMusicOpen,setOnlineMusicOpen]=useState(false);

  const [email,setEmail]=useState('');

  const [password,setPassword]=useState('');

  const [authMode,setAuthMode]=useState('signin');

  const [prefs,setPrefs]=useState(()=>loadStoredPrefs(initialCachedSessionRef.current?.user?.id||null));

  const [notice,setNoticeRaw]=useState('');

  const [toasts,setToasts]=useState([]);

  const toastTimersRef=useRef(new Map());

  function dismissToast(id){
    const timer=toastTimersRef.current.get(id);
    if(timer){
      clearTimeout(timer);
      toastTimersRef.current.delete(id);
    }
    setToasts(items=>items.filter(t=>t.id!==id));
  }

  function addToast({message,variant='info',undoLabel='Undo',onUndo=null,durationMs}){
    const text=String(message||'').trim();
    if(!text)return;
    const id=`${Date.now()}-${Math.random().toString(36).slice(2,7)}`;
    const ttl=durationMs||(onUndo?6500:4200);
    setToasts(prev=>{
      const filtered=prev.filter(t=>t.message!==text).slice(-2);
      return [...filtered,{id,message:text,variant,undoLabel,onUndo,ttl}];
    });
    const timer=setTimeout(()=>dismissToast(id),ttl);
    toastTimersRef.current.set(id,timer);
  }

  function inferToastVariant(msg){
    const low=String(msg||'').toLowerCase();
    if(/fail|error|prohibit|unavailable|invalid|cannot|could not|not allowed|blocked/.test(low))return 'error';
    if(/already|empty|sign in|warning|skipped/.test(low))return 'warning';
    if(/saved|renamed|created|restored|uploaded|added|copied|started|published|reset/.test(low))return 'success';
    return 'info';
  }

  function setNotice(msg){
    const text=String(msg||'');
    setNoticeRaw(text);
    if(text.trim()){
      addToast({message:text,variant:inferToastVariant(text)});
    }
  }

  const [songs,setSongs]=useState([]);

  const [sharedSongs,setSharedSongs]=useState([]);

  const [sharingSupported,setSharingSupported]=useState(true);

  const [sharedFavIds,setSharedFavIds]=useState([]);

  const [bulkProgress,setBulkProgress]=useState(null);

  const lastSelectedIndexRef=useRef(null);

  const [copyPicker,setCopyPicker]=useState(null);
  const [copyPickerSearch,setCopyPickerSearch]=useState('');
  const [inlineCreateName,setInlineCreateName]=useState('');
  const [inlineCreateBusy,setInlineCreateBusy]=useState(false);
  const [menuExpandedArtists,setMenuExpandedArtists]=useState(false);
  const [menuPos,setMenuPos]=useState({left:12,top:12,maxHeight:500});
  const [menuFadeBottom,setMenuFadeBottom]=useState(false);
  const contextMenuRef=useRef(null);
  const menuScrollRef=useRef(null);
  const menuTriggerRef=useRef(null);
  const menuSwipeRef=useRef(null);
  const copySwipeRef=useRef(null);

  const [folders,setFolders]=useState([]);

  const [playlists,setPlaylists]=useState([]);

  const [publicSongs,setPublicSongs]=useState([]);

  const [publicFolders,setPublicFolders]=useState([]);

  const [publicFolderSongs,setPublicFolderSongs]=useState([]);

  // PUBLIC-LIB-START

  useEffect(()=>{

    let active=true;

    async function loadPublicLibrary(){

      if(!supabase)return;

      const [songsRes,foldersRes,linksRes]=await Promise.all([

        supabase.from('shared_songs').select('*').order('created_at',{ascending:false}),

        supabase.from('folders').select('*').eq('is_public',true).order('name'),

        supabase.from('public_folder_songs').select('*')

      ]);

      if(!active)return;

      if(songsRes.error)console.error('Public songs failed:',songsRes.error.message);

      else setPublicSongs(songsRes.data||[]);

      if(foldersRes.error)console.error('Public folders failed:',foldersRes.error.message);

      else setPublicFolders(foldersRes.data||[]);

      if(linksRes.error)console.error('Public folder songs failed:',linksRes.error.message);

      else setPublicFolderSongs(linksRes.data||[]);

    }

    loadPublicLibrary();

    return ()=>{active=false};

  },[]);

  // keep public folders in the sidebar even if the private folder loader overwrites `folders`

  useEffect(()=>{

    if(!publicFolders.length)return;

    const missing=publicFolders.filter(pf=>!folders.some(f=>f.id===pf.id));

    if(missing.length)setFolders(items=>[...items,...missing.filter(pf=>!items.some(f=>f.id===pf.id))]);

  },[folders,publicFolders]);

  // PUBLIC-LIB-END

  const [guestBrowse,setGuestBrowse]=useState(false);

  function isOwnedSong(song){
    if(!song||song._isPublic)return false;
    return !session?.user?.id || !song.user_id || song.user_id===session.user.id;
  }

  function saveSharedFavIds(nextIds){
    setSharedFavIds(nextIds);
    const uid=session?.user?.id;
    if(!uid)return;
    try{localStorage.setItem(`im-shared-favs-${uid}`,JSON.stringify(nextIds));}catch{}
  }

  useEffect(()=>{
    const uid=session?.user?.id;
    if(!uid){setSharedFavIds([]);return;}
    try{
      const raw=JSON.parse(localStorage.getItem(`im-shared-favs-${uid}`)||'[]');
      setSharedFavIds(Array.isArray(raw)?raw:[]);
    }catch{setSharedFavIds([]);}
  },[session?.user?.id]);

  useEffect(()=>{
    const reload=async()=>{
      if(!supabase)return;
      const {data,error}=await supabase.from('songs').select('*').order('created_at',{ascending:false});
      if(!error&&data){
        const {ownSongs,sharedLibrarySongs}=splitAccessibleSongs(data,session?.user?.id);
        setSongs(ownSongs);
        setSharedSongs(sharedLibrarySongs);
      }
    };
    window.addEventListener('im-songs-changed',reload);
    return ()=>window.removeEventListener('im-songs-changed',reload);
  },[session?.user?.id]);

  const [guestFolder,setGuestFolder]=useState('');

  const [guestPlayId,setGuestPlayId]=useState('');

  const [guestPlaying,setGuestPlaying]=useState(false);

  const [guestTime,setGuestTime]=useState(0);

  const [guestDur,setGuestDur]=useState(0);

  const guestAudioRef=useRef(null);

  const [folder,setFolder]=useState(()=>prefs.lastFolder||'all');

  const [activePage,setActivePage]=useState(()=>prefs.lastPage==='online'?'home':(prefs.lastPage||'home'));

  const [searchSeedQuery,setSearchSeedQuery]=useState('');

  const [nowPlayingOpen,setNowPlayingOpen]=useState(false);

  const [artPalette,setArtPalette]=useState(()=>getFallbackPalette('isai-mazhai'));

  const [contextMenu,setContextMenu]=useState(null);

  const [commandOpen,setCommandOpen]=useState(false);

  const [avatarMenuOpen,setAvatarMenuOpen]=useState(false);

  const [foldersOpen,setFoldersOpen]=useState(true);

  const [playlistsOpen,setPlaylistsOpen]=useState(true);

  const [editingSongId,setEditingSongId]=useState(null);

  const [localArtMap,setLocalArtMap]=useState({});

  const [dragFileActive,setDragFileActive]=useState(false);

  const dragDepthRef=useRef(0);

  const [uploadQueue,setUploadQueue]=useState([]);

  const [dupPrompt,setDupPrompt]=useState(null);

  const [audiusTrending,setAudiusTrending]=useState([]);

  const [audiusLoading,setAudiusLoading]=useState(false);

  const [audiusError,setAudiusError]=useState('');

  const [dragQueueIndex,setDragQueueIndex]=useState(null);

  const [dragOverQueueIndex,setDragOverQueueIndex]=useState(null);

  const [search,setSearch]=useState('');

  const [sort,setSort]=useState(()=>prefs.librarySort||'newest');

  const [current,setCurrent]=useState(null);

  const [playing,setPlaying]=useState(false);

  const [url,setUrl]=useState('');

  const [busy,setBusy]=useState(false);

  const [playlistName,setPlaylistName]=useState('');

  const [dialog,setDialog]=useState(null);

  const [dialogText,setDialogText]=useState('');

  const [selectedSong,setSelectedSong]=useState(null);

  const [editTitle,setEditTitle]=useState('');

  const [editArtist,setEditArtist]=useState('');

  const [editAlbum,setEditAlbum]=useState('');

  const [editNotes,setEditNotes]=useState('');

  const [editLyrics,setEditLyrics]=useState('');

  const [recentIds,setRecentIds]=useState(()=>{
    try{return JSON.parse(localStorage.getItem('im-recent-ids-v1')||'[]')}
    catch{return []}
  });

  const [historyItems,setHistoryItems]=useState(()=>{
    try{return JSON.parse(localStorage.getItem('im-listening-history-v1')||'[]')}
    catch{return []}
  });

  const [smartQueue,setSmartQueue]=useState(()=>{
    try{
      const raw=JSON.parse(localStorage.getItem('im-queue-v1')||'[]');
      return Array.isArray(raw)?raw.map(normalizeQueueItem).filter(Boolean):[];
    }catch{return []}
  });

  const [queueOpen,setQueueOpen]=useState(false);

  const [queueTab,setQueueTab]=useState('queue');

  const [youtubeTrack,setYoutubeTrack]=useState(null);

  const [spotifyTrack,setSpotifyTrack]=useState(null);

  const [youtubeDisplayMode,setYoutubeDisplayMode]=useState('audio');

  const ytMountRef=useRef(null);

  const ytPlayerRef=useRef(null);

  const ytProgressTimerRef=useRef(null);

  const playSessionIdRef=useRef(0);

  const offlineBlobUrlRef=useRef(null);

  const [offlineIds,setOfflineIds]=useState([]);

  const [pickerOpen,setPickerOpen]=useState(false);

  const [pickerSel,setPickerSel]=useState([]);

  const [pickerSearch,setPickerSearch]=useState('');

  const [addTo,setAddTo]=useState(null);

  const [addToSearch,setAddToSearch]=useState('');

  const [menuSub,setMenuSub]=useState('');

  const [addSongsOpen,setAddSongsOpen]=useState(false);

  const [uploadFolderId,setUploadFolderId]=useState('');

  const [studioItems,setStudioItems]=useState([]);

  const [studioBusy,setStudioBusy]=useState(false);

  const [studioStatus,setStudioStatus]=useState('');

  const studioInput=useRef(null);

  const ffmpegRef=useRef(null);

  const ffmpegLoadedRef=useRef(false);

  const [diaryEntries,setDiaryEntries]=useState(()=>{

    try{return JSON.parse(localStorage.getItem('im-diary')||'[]')}

    catch{return []}

  });

  const [diaryText,setDiaryText]=useState('');

  const [diaryMood,setDiaryMood]=useState('Peaceful');

  const [backupBusy,setBackupBusy]=useState(false);

  const backupInput=useRef(null);

  const sleepFadeRef=useRef(null);

  const [menuSong,setMenuSong]=useState(null);

  useEffect(()=>{setMenuSub('')},[menuSong]);

  const [shuffle,setShuffle]=useState(false);

  const [repeatMode,setRepeatMode]=useState('off');

  const [duration,setDuration]=useState(0);

  const [volume,setVolume]=useState(0.8);

  const [muted,setMuted]=useState(false);

  const [speed,setSpeed]=useState(1);

  const [eqEnabled,setEqEnabled]=useState(false);

  const [eqOpen,setEqOpen]=useState(false);

  const [settingsOpen,setSettingsOpen]=useState(false);

  const [eqBands,setEqBands]=useState(()=>Array(10).fill(0));

  const [eqPresetName,setEqPresetName]=useState('Flat');

  const [bufferedPercent,setBufferedPercent]=useState(0);

  const [miniSeekHover,setMiniSeekHover]=useState(null);

  const audioContextRef=useRef(null);

  const eqNodesRef=useRef(null);

  const analyserNodeRef=useRef(null);

  const [abA,setAbA]=useState(null);

  const [abB,setAbB]=useState(null);

  const [sleepMinutes,setSleepMinutes]=useState(0);

  const [selectedSongIds,setSelectedSongIds]=useState(()=>new Set());

  const [selectionMode,setSelectionMode]=useState(false);

  const [bulkPicker,setBulkPicker]=useState(null);

  const [bulkPickerSearch,setBulkPickerSearch]=useState('');

  const [bulkPickerNewName,setBulkPickerNewName]=useState('');

  const [bulkMoreOpen,setBulkMoreOpen]=useState(false);

  const selectHistoryRef=useRef(false);

  const longPressTimerRef=useRef(null);

  const suppressSongClickRef=useRef(false);

  const sleepRef=useRef(null);

  const audio=useRef(null);

  const audioA=useRef(null);

  const audioB=useRef(null);

  const activeDeckRef=useRef(0);

  const preloadedRef=useRef(null);

  const preloadingRef=useRef(false);

  const transitionRef=useRef(false);

  const fadeRafRef=useRef(null);

  const transitionMode=prefs.transitionMode||'gapless';

  const crossfadeSeconds=transitionMode==='crossfade'?Math.max(1,Math.min(10,Number(prefs.crossfadeSeconds)||4)):0;

  const transitionModeRef=useRef(transitionMode);

  const crossfadeSecondsRef=useRef(crossfadeSeconds);

  transitionModeRef.current=transitionMode;

  crossfadeSecondsRef.current=crossfadeSeconds;

  const fileInput=useRef(null);

  const zipInput=useRef(null);

  const sleepTimerRef=useRef(null);

  const currentRef=useRef(current);
  const smartQueueRef=useRef(smartQueue);
  const shuffleRef=useRef(shuffle);
  const repeatModeRef=useRef(repeatMode);
  const volumeRef=useRef(volume);
  const mutedRef=useRef(muted);
  const speedRef=useRef(speed);
  const visibleRef=useRef([]);
  const handleTrackEndedRef=useRef(()=>{});

  currentRef.current=current;
  smartQueueRef.current=smartQueue;
  shuffleRef.current=shuffle;
  repeatModeRef.current=repeatMode;
  volumeRef.current=volume;
  mutedRef.current=muted;
  speedRef.current=speed;

  const shortcutActionsRef=useRef({});

  function updatePref(key,value){
    setPrefs(prev=>{
      const next={...prev,[key]:value};
      saveStoredPrefs(next,session?.user?.id);
      return next;
    });
  }

  function updatePrefsPatch(patch){
    setPrefs(prev=>{
      const next={...prev,...patch};
      saveStoredPrefs(next,session?.user?.id);
      return next;
    });
  }

  function resetPreferences(){
    const reset={...DEFAULT_PREFS};
    setPrefs(reset);
    saveStoredPrefs(reset,session?.user?.id);
    setSort(reset.librarySort);
    setFolder(reset.lastFolder);
    setActivePage(reset.lastPage);
    setNotice('Preferences reset to defaults.');
  }

  const PAGE_ORDER=['home','search','library','stats','profile'];

  function navigatePage(page){
    const prevIdx=PAGE_ORDER.indexOf(activePage);
    const nextIdx=PAGE_ORDER.indexOf(page);
    const dir=(prevIdx!==-1 && nextIdx!==-1 && nextIdx<prevIdx)?'back':'forward';
    navigateWithTransition(dir,()=>{
      setActivePage(page);
      updatePref('lastPage',page);
      setOnlineMusicOpen(false);
      setJamOpen(false);
      setAddSongsOpen(false);
      setContextMenu(null);
      if(page!=='library'){
        setSelectedSongIds(new Set());
        setSelectionMode(false);
        setBulkPicker(null);
        setBulkMoreOpen(false);
        lastSelectedIndexRef.current=null;
      }
    });
    if(typeof window!=='undefined'){
      window.scrollTo({top:0,behavior:'auto'});
    }
    setMobileNavOpen(false);
  }

  function openContextMenu(e,type,target){
    if(e){
      e.preventDefault();
      e.stopPropagation();
    }
    const trigger=e?.currentTarget||(typeof document!=='undefined'?document.activeElement:null);
    menuTriggerRef.current=trigger;
    const vw=typeof window!=='undefined'?window.innerWidth||1200:1200;
    const vh=typeof window!=='undefined'?window.innerHeight||800:800;
    const anchorRect=(e?.type==='click'&&trigger?.getBoundingClientRect)?trigger.getBoundingClientRect():null;
    const clientX=Number.isFinite(e?.clientX)&&e.clientX>0?e.clientX:(anchorRect?anchorRect.left:Math.round(vw/2));
    const clientY=Number.isFinite(e?.clientY)&&e.clientY>0?e.clientY:(anchorRect?anchorRect.bottom:Math.round(vh/2));
    const initialPos=computeContextMenuPosition({
      clientX,
      clientY,
      anchorRect,
      menuWidth:256,
      menuHeight:420,
      viewportWidth:vw,
      viewportHeight:vh
    });
    setMenuPos(initialPos);
    setMenuExpandedArtists(false);
    setMenuSong(null);
    setContextMenu({type,target,x:initialPos.left,y:initialPos.top,clientX,clientY,anchorRect});
  }

  const miniSwipeRef=useRef(null);
  const [miniDragY,setMiniDragY]=useState(0);

  function closeContextMenu(restoreFocus=true){
    setContextMenu(null);
    setMenuExpandedArtists(false);
    setMenuFadeBottom(false);
    if(restoreFocus && menuTriggerRef.current && typeof menuTriggerRef.current.focus==='function'){
      const trig=menuTriggerRef.current;
      requestAnimationFrame(()=>{
        try{if(document.contains(trig))trig.focus();}catch{}
      });
    }
  }

  function closeMobileDrawer(){
    setMobileNavOpen(false);
  }

  const [installPrompt,setInstallPrompt]=useState(null);

  useEffect(()=>{
    const onVisibility=()=>{
      document.documentElement.toggleAttribute('data-tab-hidden',document.hidden);
    };
    const onBeforeInstall=e=>{
      e.preventDefault();
      setInstallPrompt(e);
    };
    const onInstalled=()=>setInstallPrompt(null);
    onVisibility();
    document.addEventListener('visibilitychange',onVisibility);
    window.addEventListener('beforeinstallprompt',onBeforeInstall);
    window.addEventListener('appinstalled',onInstalled);
    return ()=>{
      document.removeEventListener('visibilitychange',onVisibility);
      window.removeEventListener('beforeinstallprompt',onBeforeInstall);
      window.removeEventListener('appinstalled',onInstalled);
    };
  },[]);

  async function handleInstallApp(){
    if(!installPrompt)return;
    installPrompt.prompt();
    const choice=await installPrompt.userChoice.catch(()=>null);
    if(choice?.outcome==='accepted'){
      addToast({message:'Installing Isai Mazhai app...',variant:'success'});
    }
    setInstallPrompt(null);
  }

  function playAlbumTracks(tracks){
    const valid=(Array.isArray(tracks)?tracks:[]).map(normalizeQueueItem).filter(Boolean);
    if(!valid.length)return;
    preloadedRef.current=null;
    setSmartQueue(valid.slice(1));
    playSong(tracks[0]);
  }

  async function loadAudiusTrending(){
    if(audiusLoading)return;
    setAudiusLoading(true);
    setAudiusError('');
    try{
      const bases=['https://discoveryprovider.audius.co/v1','https://api.audius.co/v1'];
      let list=null;
      let lastErr=null;
      for(const base of bases){
        try{
          const res=await fetch(`${base}/tracks/trending?limit=10&app_name=isai_mazhai`,{headers:{Accept:'application/json'}});
          if(!res.ok)throw new Error(`Audius returned ${res.status}`);
          const json=await res.json();
          if(!Array.isArray(json.data))throw new Error('Unexpected response');
          list=json.data.map(t=>({...t,_audiusBase:base}));
          break;
        }catch(err){lastErr=err;}
      }
      if(!list)throw lastErr||new Error('Audius unavailable');
      setAudiusTrending(list);
    }catch(err){
      setAudiusError(err?.message||'Could not load trending Audius tracks.');
    }finally{
      setAudiusLoading(false);
    }
  }

  useEffect(()=>{
    if(!session?.user?.id)return;
    const loaded=loadStoredPrefs(session.user.id);
    setPrefs(loaded);
    setSort(loaded.librarySort||'newest');
    if(loaded.lastFolder)setFolder(loaded.lastFolder);
    if(loaded.lastPage&&loaded.lastPage!=='online')setActivePage(loaded.lastPage);
  },[session?.user?.id]);

  const motionDowngradedRef=useRef(false);
  const motion=useMotion();

  const currentSection=onlineMusicOpen?'online':(jamOpen?'jam':(activePage==='library'&&folder==='favorites'?'favorites':activePage||'home'));

  const miniPlayerRef=useRef(null);

  useEffect(()=>{
    const root=document.documentElement;
    const preset=ACCENT_PRESETS[prefs.accent];
    root.setAttribute('data-theme',prefs.theme||'monsoon');
    root.setAttribute('data-section',currentSection);
    root.setAttribute('data-player-layout',prefs.playerLayout||'standard');
    root.style.setProperty('--sidebar-w',prefs.sidebarCollapsed?'0px':'245px');
    if(preset && prefs.accent!=='sunset'){
      root.style.setProperty('--accent',preset.primary);
      root.style.setProperty('--accent-2',preset.secondary);
      root.style.setProperty('--accent-gradient',`linear-gradient(135deg, ${preset.primary}, ${preset.secondary})`);
      root.style.setProperty('--accent-glow',preset.glow);
      root.style.setProperty('--im-accent',preset.primary);
      root.style.setProperty('--im-accent-2',preset.secondary);
      root.style.setProperty('--im-accent-glow',preset.glow);
    }else{
      ['--accent','--accent-2','--accent-gradient','--accent-glow','--im-accent','--im-accent-2','--im-accent-glow'].forEach(p=>root.style.removeProperty(p));
    }
  },[prefs.theme,prefs.accent,prefs.playerLayout,prefs.sidebarCollapsed,currentSection]);

  useEffect(()=>{
    const root=document.documentElement;
    const el=miniPlayerRef.current;
    if(!current||!el){
      root.style.setProperty('--player-h','0px');
      return;
    }
    const sync=()=>root.style.setProperty('--player-h',`${Math.round(el.getBoundingClientRect().height)}px`);
    sync();
    if(typeof ResizeObserver!=='function')return;
    const ro=new ResizeObserver(sync);
    ro.observe(el);
    return ()=>ro.disconnect();
  },[current?.id,prefs.playerLayout]);

  const durCacheRef=useRef(()=>{
    try{return JSON.parse(localStorage.getItem('im-dur-cache-v1')||'{}')||{};}catch{return {};}
  });
  const durProbeActiveRef=useRef(new Set());

  function recordSongDuration(songId,rawDur){
    const dur=Math.round(Number(rawDur)||0);
    if(!songId||!Number.isFinite(dur)||dur<=0)return;
    const map=typeof durCacheRef.current==='function'?(durCacheRef.current=durCacheRef.current()):durCacheRef.current;
    if(map[songId]===dur)return;
    map[songId]=dur;
    try{localStorage.setItem('im-dur-cache-v1',JSON.stringify(map));}catch{}
    setSongs(prev=>prev.some(s=>s.id===songId&&!(s.duration>0))?prev.map(s=>s.id===songId?{...s,duration:dur}:s):prev);
    setPublicSongs(prev=>prev.some(s=>s.id===songId&&!(s.duration>0))?prev.map(s=>s.id===songId?{...s,duration:dur}:s):prev);
  }

  useEffect(()=>{
    const map=typeof durCacheRef.current==='function'?(durCacheRef.current=durCacheRef.current()):durCacheRef.current;
    if(songs.some(s=>!(s.duration>0)&&map[s.id]>0)){
      setSongs(prev=>prev.map(s=>(!(s.duration>0)&&map[s.id]>0)?{...s,duration:map[s.id]}:s));
    }
    if(publicSongs.some(s=>!(s.duration>0)&&map[s.id]>0)){
      setPublicSongs(prev=>prev.map(s=>(!(s.duration>0)&&map[s.id]>0)?{...s,duration:map[s.id]}:s));
    }
  },[songs.length,publicSongs.length]);

  useEffect(()=>{
    if(!session?.user?.id)return;
    const candidates=[...songs,...publicSongs].filter(s=>!s.deleted_at&&!(s.duration>0)&&s.storage_path&&!durProbeActiveRef.current.has(s.id)).slice(0,8);
    if(!candidates.length)return;
    let cancelled=false;
    (async()=>{
      for(const item of candidates){
        if(cancelled)break;
        durProbeActiveRef.current.add(item.id);
        try{
          const url=await getSongPlaybackUrl(item);
          if(cancelled||!url)continue;
          await new Promise(resolve=>{
            const probe=new Audio();
            probe.preload='metadata';
            const done=()=>{
              probe.onloadedmetadata=null;
              probe.onerror=null;
              probe.src='';
              resolve();
            };
            const t=setTimeout(done,4000);
            probe.onloadedmetadata=()=>{
              clearTimeout(t);
              if(Number.isFinite(probe.duration)&&probe.duration>0){
                recordSongDuration(item.id,probe.duration);
              }
              done();
            };
            probe.onerror=()=>{clearTimeout(t);done();};
            probe.src=url;
          });
        }catch{}
      }
    })();
    return ()=>{cancelled=true;};
  },[session?.user?.id,songs.length,publicSongs.length]);

  const [reducedReason,setReducedReason]=useState(()=>prefersReducedMotion()?'system':'');
  const [reducedBannerDismissed,setReducedBannerDismissed]=useState(false);

  function enableAnimationsAnyway(){
    const target=typeof window!=='undefined'&&window.innerWidth<=768?'balanced':'extreme';
    setReducedReason('');
    setReducedBannerDismissed(true);
    setPrefs(prev=>{
      const next={...prev,motionOverride:true,motionIntensity:target};
      saveStoredPrefs(next,session?.user?.id);
      return next;
    });
    setMotionHubMode(target,true);
    addToast({message:`Animations enabled (${target}).`,variant:'info'});
  }

  useEffect(()=>{
    if(!prefs.motionOverride && prefersReducedMotion()){
      setReducedReason('system');
      setMotionHubMode('off',false);
      return;
    }
    if(!prefs.motionOverride && prefs.motionIntensity==='extreme' && isLowSpecDevice() && !motionDowngradedRef.current){
      motionDowngradedRef.current=true;
      setReducedReason('low-power');
      setMotionHubMode('balanced',false);
      updatePref('motionIntensity','balanced');
      return;
    }
    setMotionHubMode(prefs.motionIntensity,Boolean(prefs.motionOverride));
  },[prefs.motionIntensity,prefs.motionOverride]);

  const sidebarRef=useRef(null);
  const toastSwipeRef=useRef({});

  useEffect(()=>{
    return mountGlobalMotionInteractions();
  },[]);

  useEffect(()=>{
    if(typeof window==='undefined'||!window.location.search.includes('uidebug=1'))return;
    const scan=()=>{
      document.querySelectorAll('.im-guest-card *, .auth-card *, .layout *').forEach(el=>{
        const r=el.getBoundingClientRect();
        if(r.width>0&&r.right>window.innerWidth+0.5){
          el.style.outline='2px dashed #F87171';
          el.setAttribute('data-im-overflow','1');
        }
      });
    };
    const id=setTimeout(scan,400);
    return ()=>clearTimeout(id);
  },[guestBrowse,activePage,session?.user?.id]);

  useEffect(()=>{
    return observeScrollReveals();
  },[activePage,session?.user?.id,songs.length]);

  const [splashOpen,setSplashOpen]=useState(()=>{
    try{
      if(initialCachedSessionRef.current)return false;
      if(prefersReducedMotion() || getDefaultMotionIntensity()==='off')return false;
      if(sessionStorage.getItem('im-splash-shown'))return false;
      return true;
    }catch{return false;}
  });
  const [idleScreensaver,setIdleScreensaver]=useState(false);

  useEffect(()=>{
    if(!splashOpen || motion.isOff){
      setSplashOpen(false);
      return;
    }
    try{sessionStorage.setItem('im-splash-shown','1');}catch{}
    const t=setTimeout(()=>setSplashOpen(false),1150);
    return ()=>clearTimeout(t);
  },[splashOpen,motion.isOff]);

  useEffect(()=>{
    if(!playing || motion.isOff || !current?.id){
      setIdleScreensaver(false);
      return;
    }
    let timer=0;
    const arm=()=>{
      clearTimeout(timer);
      timer=setTimeout(()=>setIdleScreensaver(true),60000);
    };
    const wake=()=>{
      setIdleScreensaver(false);
      arm();
    };
    arm();
    window.addEventListener('pointerdown',wake,{passive:true});
    window.addEventListener('keydown',wake,{passive:true});
    window.addEventListener('touchstart',wake,{passive:true});
    window.addEventListener('wheel',wake,{passive:true});
    return ()=>{
      clearTimeout(timer);
      window.removeEventListener('pointerdown',wake);
      window.removeEventListener('keydown',wake);
      window.removeEventListener('touchstart',wake);
      window.removeEventListener('wheel',wake);
    };
  },[playing,motion.isOff,current?.id]);

  useEffect(()=>{
    const sb=sidebarRef.current;
    if(!sb)return;
    const activeItem=sb.querySelector('.im-nav-item.selected');
    if(activeItem){
      sb.style.setProperty('--nav-pill-y',`${activeItem.offsetTop}px`);
      sb.style.setProperty('--nav-pill-h',`${activeItem.offsetHeight}px`);
      sb.style.setProperty('--nav-pill-o','1');
    }else{
      sb.style.setProperty('--nav-pill-o','0');
    }
  },[activePage,folder,onlineMusicOpen,session?.user?.id,prefs.sidebarCollapsed]);

  useEffect(()=>{
    setFpsDowngradeHandler((fps,nextTier='balanced')=>{
      if(motionDowngradedRef.current||prefs.motionOverride)return;
      motionDowngradedRef.current=true;
      setReducedReason('low-power');
      setReducedBannerDismissed(false);
      setMotionHubMode(nextTier,false);
      updatePref('motionIntensity',nextTier);
      addToast({message:`Motion switched to ${nextTier==='smooth'?'Smooth':'Balanced'} (${fps} fps detected).`,variant:'info'});
    });
    return ()=>setFpsDowngradeHandler(null);
  },[prefs.motionOverride]);

  useEffect(()=>{
    if(typeof window==='undefined')return;
    const vv=window.visualViewport;
    if(!vv)return;
    const checkKb=()=>{
      const kbOpen=(window.innerHeight-vv.height)>140;
      document.body.classList.toggle('kb-open',kbOpen);
    };
    vv.addEventListener('resize',checkKb);
    return ()=>{
      vv.removeEventListener('resize',checkKb);
      document.body.classList.remove('kb-open');
    };
  },[]);

  useEffect(()=>{
    if(typeof window==='undefined'||typeof window.matchMedia!=='function')return;
    const mq=window.matchMedia('(max-width: 860px)');
    const sync=()=>{
      setIsMobileDrawerViewport(mq.matches);
      if(!mq.matches)setMobileNavOpen(false);
    };
    sync();
    mq.addEventListener?.('change',sync);
    return ()=>mq.removeEventListener?.('change',sync);
  },[]);

  useEffect(()=>{
    if(typeof window==='undefined')return;
    if(selectionMode){
      if(!selectHistoryRef.current){
        try{
          window.history.pushState({...(window.history.state||{}),imSelectMode:true},'');
          selectHistoryRef.current=true;
        }catch{}
      }
      const onPop=()=>{
        selectHistoryRef.current=false;
        setSelectionMode(false);
        setSelectedSongIds(new Set());
        setBulkPicker(null);
        setBulkMoreOpen(false);
        lastSelectedIndexRef.current=null;
      };
      window.addEventListener('popstate',onPop);
      return ()=>window.removeEventListener('popstate',onPop);
    }else if(selectHistoryRef.current){
      selectHistoryRef.current=false;
    }
  },[selectionMode]);

  useEffect(()=>{
    if(typeof document==='undefined')return;
    const drawerActive=Boolean(mobileNavOpen && isMobileDrawerViewport);
    const anyModal=Boolean(onlineMusicOpen||jamOpen||settingsOpen||addSongsOpen||nowPlayingOpen||dialog||eqOpen||drawerActive||bulkPicker||bulkMoreOpen);
    document.body.classList.toggle('im-modal-open',anyModal);
    document.body.classList.toggle('im-drawer-open',drawerActive);
    document.body.classList.toggle('im-np-open',Boolean(nowPlayingOpen));
    return ()=>{
      document.body.classList.remove('im-modal-open');
      document.body.classList.remove('im-drawer-open');
      document.body.classList.remove('im-np-open');
    };
  },[onlineMusicOpen,jamOpen,settingsOpen,addSongsOpen,nowPlayingOpen,dialog,eqOpen,mobileNavOpen,isMobileDrawerViewport,bulkPicker,bulkMoreOpen]);

  useEffect(()=>{
    if(!session||typeof window==='undefined')return;
    const warm=()=>{
      preloadChunk(()=>import('./GlobalSearch.jsx'));
      preloadChunk(()=>import('./NowPlayingOverlay.jsx'));
    };
    if(typeof window.requestIdleCallback==='function'){
      const id=window.requestIdleCallback(warm,{timeout:2000});
      return ()=>window.cancelIdleCallback?.(id);
    }
    const tid=setTimeout(warm,1200);
    return ()=>clearTimeout(tid);
  },[Boolean(session)]);

  useEffect(()=>{
    let active=true;
    const direct=current?.artwork||getCachedTrackArtwork(current);
    const seed=current?.title||current?.filename||'isai-mazhai';
    if(direct){
      extractArtworkPalette(direct,seed).then(palette=>{if(active)setArtPalette(palette);});
    } else if(current){
      extractArtworkPalette('',seed).then(palette=>{if(active)setArtPalette(palette);});
      lookupItunesCover(current).then(url=>{
        if(active&&url){
          extractArtworkPalette(url,seed).then(palette=>{if(active)setArtPalette(palette);});
        }
      });
    } else {
      extractArtworkPalette('',seed).then(palette=>{if(active)setArtPalette(palette);});
    }
    return ()=>{active=false};
  },[current?.id,current?.artwork]);

  useEffect(()=>{
    if(session?.user?.id && activePage==='home' && audiusTrending.length===0 && !audiusLoading && !audiusError){
      loadAudiusTrending();
    }
  },[session?.user?.id,activePage]);

  useEffect(()=>{
    if(!contextMenu && !avatarMenuOpen)return;
    const handleOutside=()=>{
      setContextMenu(null);
      setAvatarMenuOpen(false);
    };
    const handleScroll=(e)=>{
      // Keep the menu open while scrolling inside the context menu itself on mobile
      if(e?.target?.closest?.('.im-context-menu'))return;
      setContextMenu(null);
      setAvatarMenuOpen(false);
    };
    window.addEventListener('click',handleOutside);
    window.addEventListener('scroll',handleScroll,true);
    return ()=>{
      window.removeEventListener('click',handleOutside);
      window.removeEventListener('scroll',handleScroll,true);
    };
  },[contextMenu,avatarMenuOpen]);

  useEffect(()=>{
    const onKeyDown=e=>{
      const act=shortcutActionsRef.current;
      if(!act.session)return;
      const target=e.target;
      const isEditable=target&&(target.tagName==='INPUT'||target.tagName==='TEXTAREA'||target.tagName==='SELECT'||target.isContentEditable);

      if(e.key==='Escape'){
        if(act.commandOpen){setCommandOpen(false);return;}
        if(act.avatarMenuOpen){setAvatarMenuOpen(false);return;}
        if(act.contextMenu){setContextMenu(null);return;}
        if(act.mobileNavOpen){setMobileNavOpen(false);return;}
        if(act.bulkPicker){setBulkPicker(null);return;}
        if(act.bulkMoreOpen){setBulkMoreOpen(false);return;}
        if(act.dialog){setDialog(null);return;}
        if(act.addSongsOpen){setAddSongsOpen(false);return;}
        if(act.settingsOpen){setSettingsOpen(false);return;}
        if(act.nowPlayingOpen){setNowPlayingOpen(false);return;}
        if(act.onlineMusicOpen){setOnlineMusicOpen(false);return;}
        if(act.jamOpen){setJamOpen(false);return;}
        if(act.queueOpen){setQueueOpen(false);return;}
        if(act.selectionMode||(act.selectedSongIds&&act.selectedSongIds.size>0)){
          exitSelectionMode();
          return;
        }
        return;
      }

      if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='k'){
        e.preventDefault();
        setCommandOpen(v=>!v);
        return;
      }

      if(isEditable)return;
      if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='q'){
        e.preventDefault();
        setQueueOpen(v=>!v);
        return;
      }
      if(e.key==='/'&&!e.ctrlKey&&!e.metaKey&&!e.altKey){
        e.preventDefault();
        setCommandOpen(true);
        return;
      }
      if(e.key.toLowerCase()==='q'&&!e.ctrlKey&&!e.metaKey&&!e.altKey){
        e.preventDefault();
        setQueueOpen(v=>!v);
        return;
      }
      if(e.key.toLowerCase()==='l'&&!e.ctrlKey&&!e.metaKey&&!e.altKey){
        if(act.current&&getTrackSource(act.current)==='personal'&&act.toggleFav){
          e.preventDefault();
          act.toggleFav(act.current);
        }
        return;
      }
      if((e.key==='ArrowUp'||e.key==='ArrowDown')&&!e.ctrlKey&&!e.metaKey&&!e.altKey){
        if(!act.commandOpen&&!act.dialog&&!act.onlineMusicOpen&&!act.jamOpen&&!act.contextMenu){
          e.preventDefault();
          const delta=e.key==='ArrowUp'?0.05:-0.05;
          setMuted(false);
          setVolume(v=>Math.max(0,Math.min(1,Number((v+delta).toFixed(2)))));
        }
        return;
      }
      if((e.ctrlKey||e.metaKey)&&e.key==='ArrowRight'){
        e.preventDefault();
        act.playStep(1);
        return;
      }
      if((e.ctrlKey||e.metaKey)&&e.key==='ArrowLeft'){
        e.preventDefault();
        act.playStep(-1);
        return;
      }
      if(e.key===' '&&!e.ctrlKey&&!e.metaKey&&!e.altKey){
        if(act.current){
          e.preventDefault();
          if(!e.repeat)act.togglePlayPause();
        }
        return;
      }
      if(e.key==='ArrowRight'&&!e.ctrlKey&&!e.metaKey&&!e.altKey){
        if(act.current){
          e.preventDefault();
          const nextT=Math.min((getPlaybackTime()||0)+5,act.duration||Number.MAX_SAFE_INTEGER);
          act.seekUnified(nextT);
        }
        return;
      }
      if(e.key==='ArrowLeft'&&!e.ctrlKey&&!e.metaKey&&!e.altKey){
        if(act.current){
          e.preventDefault();
          const nextT=Math.max(0,(getPlaybackTime()||0)-5);
          act.seekUnified(nextT);
        }
        return;
      }
      if(e.key.toLowerCase()==='m'&&!e.ctrlKey&&!e.metaKey&&!e.altKey){
        if(!e.repeat)setMuted(v=>!v);
        return;
      }
      if(e.key==='?'&&!e.ctrlKey&&!e.metaKey){
        e.preventDefault();
        setDialog({type:'shortcuts'});
      }
    };
    window.addEventListener('keydown',onKeyDown);
    return ()=>window.removeEventListener('keydown',onKeyDown);
  },[]);

  useEffect(()=>{
    try{
      const key=session?.user?.id?`im-queue-${session.user.id}`:'im-queue-v1';
      localStorage.setItem(key,JSON.stringify(smartQueue));
      localStorage.setItem('im-queue-v1',JSON.stringify(smartQueue));
    }catch{}
  },[smartQueue,session?.user?.id]);

  useEffect(()=>{
    if(!session?.user?.id)return;
    try{
      const saved=localStorage.getItem(`im-queue-${session.user.id}`);
      if(saved){
        const parsed=JSON.parse(saved);
        if(Array.isArray(parsed))setSmartQueue(parsed.map(normalizeQueueItem).filter(Boolean));
      }
    }catch{}
  },[session?.user?.id]);

  useEffect(()=>{
    try{localStorage.setItem('im-recent-ids-v1',JSON.stringify(recentIds))}
    catch{}
  },[recentIds]);

  useEffect(()=>{
    try{localStorage.setItem('im-listening-history-v1',JSON.stringify(historyItems))}
    catch{}
  },[historyItems]);

  useEffect(()=>{
    [audioA.current,audioB.current].forEach(player=>{
      if(player){
        player.volume=muted?0:volume;
        player.playbackRate=speed;
      }
    });
    const yt=ytPlayerRef.current;
    if(yt){
      try{
        if(typeof yt.setVolume==='function')yt.setVolume(muted?0:Math.round(volume*100));
        if(muted && typeof yt.mute==='function')yt.mute();
        else if(!muted && typeof yt.unMute==='function')yt.unMute();
        if(typeof yt.setPlaybackRate==='function')yt.setPlaybackRate(speed);
      }catch{}
    }
  },[volume,muted,speed]);

  useEffect(()=>()=>{
    cancelFadeAnimation();
    if(sleepTimerRef.current)clearTimeout(sleepTimerRef.current);
    toastTimersRef.current.forEach(t=>clearTimeout(t));
    toastTimersRef.current.clear();
    if(ytProgressTimerRef.current)clearInterval(ytProgressTimerRef.current);
    if(ytPlayerRef.current){
      try{ytPlayerRef.current.destroy()}catch{}
      ytPlayerRef.current=null;
    }
    if(offlineBlobUrlRef.current){
      try{URL.revokeObjectURL(offlineBlobUrlRef.current)}catch{}
      offlineBlobUrlRef.current=null;
    }
  },[]);

  useEffect(()=>{
    if(!supabase)return;

    supabase.auth.getSession().then(({data})=>{
      const next=data?.session||null;
      setSession(prev=>{
        if(prev?.user?.id && next?.user?.id===prev.user.id){
          return prev;
        }
        return next;
      });
    });

    const {data:{subscription}}=supabase.auth.onAuthStateChange((event,next)=>{
      if(event==='TOKEN_REFRESHED')return;
      setSession(prev=>{
        if((event==='SIGNED_IN'||event==='INITIAL_SESSION') && prev?.user?.id && next?.user?.id===prev.user.id){
          return prev;
        }
        if(event==='SIGNED_OUT'){
          loadedLibraryUidRef.current=null;
          return null;
        }
        if(prev?.user?.id && !next){
          return prev;
        }
        return next;
      });
    });

    return ()=>subscription.unsubscribe();
  },[]);

  useEffect(()=>{
    const uid=session?.user?.id||null;
    if(uid){
      if(loadedLibraryUidRef.current!==uid){
        loadedLibraryUidRef.current=uid;
        loadLibrary();
      }
    }else{
      loadedLibraryUidRef.current=null;
      setSongs([]);setFolders([]);setPlaylists([]);
    }
  },[session?.user?.id]);

  useEffect(()=>{
    let cancelled=false;
    const createdUrls=[];
    const ids=songs.map(s=>s.id).filter(Boolean);
    if(!ids.length){
      setLocalArtMap({});
      return;
    }
    loadLocalArtworkUrlMap(ids).then(map=>{
      if(cancelled){
        Object.values(map).forEach(u=>{try{URL.revokeObjectURL(u)}catch{}});
        return;
      }
      Object.values(map).forEach(u=>createdUrls.push(u));
      setLocalArtMap(map);
    });
    return ()=>{
      cancelled=true;
      createdUrls.forEach(u=>{try{URL.revokeObjectURL(u)}catch{}});
    };
  },[songs.length]);

  async function loadLibrary(){

    setBusy(true);

    const [s,f,p]=await Promise.all([

      supabase.from('songs').select('*').order('created_at',{ascending:false}),

      supabase.from('folders').select('*').order('name'),

      supabase.from('playlists').select('*').order('created_at',{ascending:false})

    ]);

    if(s.error||f.error||p.error)setNotice((s.error||f.error||p.error).message);

    else{

      const rows=s.data||[];
      const {ownSongs,sharedLibrarySongs}=splitAccessibleSongs(rows,session?.user?.id);
      setSongs(ownSongs);
      setSharedSongs(sharedLibrarySongs);

      if(rows.length>0){
        setSharingSupported(Object.prototype.hasOwnProperty.call(rows[0],'is_shared'));
      }else{
        const probe=await supabase.from('songs').select('is_shared').limit(1);
        if(probe.error && /is_shared|column/i.test(probe.error.message||'')){
          setSharingSupported(false);
        }else if(!probe.error){
          setSharingSupported(true);
        }
      }

      setFolders(f.data||[]);

      setPlaylists(p.data||[]);

    }

    const publicResult = await supabase

      .from('shared_songs')

      .select('*')

      .order('created_at', {ascending:false});

    if(publicResult.error) {

      console.error('Global music loading failed:', publicResult.error.message);

    } else {

      setPublicSongs(publicResult.data||[]);

    }

    setBusy(false);

  }

  async function auth(e){

    e.preventDefault();

    setNotice('');

    if(!supabase){setNotice('Add Supabase settings to .env.local first.');return}

    setBusy(true);

    const r=authMode==='signup'

      ? await supabase.auth.signUp({email,password})

      : await supabase.auth.signInWithPassword({email,password});

    setBusy(false);

    setNotice(r.error?.message||(authMode==='signup'?'Check your email for the confirmation link.':'Signed in.'));

  }

  async function googleSignIn(){

    setNotice('');

    if(!supabase)return;

    setBusy(true);

    const {error}=await supabase.auth.signInWithOAuth({

      provider:'google',

      options:{redirectTo:window.location.origin}

    });

    if(error){setNotice(error.message);setBusy(false)}

  }

  async function signOut(){
    stopAllPlayback(true);
    await supabase.auth.signOut();
  }

  function askDuplicateDecision(filename){
    return new Promise(resolve=>{
      setDupPrompt({filename,resolve});
    });
  }

  function updateUploadEntry(key,patch){
    setUploadQueue(items=>items.map(it=>it.key===key?{...it,...patch}:it));
  }

  async function uploadFiles(fileList,destinationFolderId=null){

    if(!session)return;

    const files=Array.from(fileList||[]).filter(f=>audioTypes.has(extOf(f.name)));

    if(!files.length){

      setNotice('No supported audio files found.');

      return;

    }

    const batchId=Date.now().toString(36);
    setUploadQueue(files.map((f,idx)=>({
      key:`${batchId}-${idx}`,
      name:f.name,
      progress:8,
      status:'hashing',
      error:''
    })));
    setBusy(true);

    let ok=0,duplicates=0,failed=0;

    try{

      const importStartedAt = performance.now();

      console.log("[Import] Upload pipeline started");

      // Prepare existing duplicate indexes once.

      const existingFingerprints=new Set();

      const existingNameSizes=new Set();

      songs.forEach(song=>{

        if(song.deleted_at)return;

        if(song.fingerprint)existingFingerprints.add(song.fingerprint);

        const sizePart=String(song.fingerprint||'').split(':')[1];

        if(song.filename && sizePart){

          existingNameSizes.add(

            `${song.filename.trim().toLowerCase()}:${sizePart}`

          );

        }

      });

      // Calculate SHA-256 hashes with four parallel workers.

      const hashStartedAt = performance.now();

      const hashes=new Array(files.length).fill('');

      let hashIndex=0;

      async function hashWorker(){

        while(true){

          const i=hashIndex++;

          if(i>=files.length)return;
          const qKey=`${batchId}-${i}`;

          try{

            const digest=await crypto.subtle.digest(

              'SHA-256',

              await files[i].arrayBuffer()

            );

            hashes[i]=Array.from(new Uint8Array(digest))

              .map(b=>b.toString(16).padStart(2,'0'))

              .join('');

            updateUploadEntry(qKey,{progress:28,status:'queued'});

          }catch(e){

            console.warn('Hash failed:',files[i].name,e);
            updateUploadEntry(qKey,{progress:25,status:'queued'});

          }

        }

      }

      await Promise.all(

        Array.from({length:Math.min(4,files.length)},()=>hashWorker())

      );

      console.log("[Import] SHA-256 hashing:", ((performance.now()-hashStartedAt)/1000).toFixed(2), "seconds");

      // Detect duplicates before starting uploads using non-blocking Keep/Skip prompt.

      const batchHashes=new Set();

      const batchNames=new Set();

      const candidates=[];

      let skipAllDups=false;

      for(let i=0;i<files.length;i++){

        const file=files[i];
        const qKey=`${batchId}-${i}`;

        const hash=hashes[i];

        const nameKey=`${file.name.trim().toLowerCase()}:${file.size}`;

        const legacyFingerprint=`${file.name}:${file.size}:${file.lastModified}`;

        const duplicate=(hash && existingFingerprints.has(`sha256:${hash}`)) ||

          existingFingerprints.has(legacyFingerprint) ||

          existingNameSizes.has(nameKey) ||

          (hash && batchHashes.has(hash)) ||

          batchNames.has(nameKey);

        if(duplicate){

          let decision=skipAllDups?'skip':await askDuplicateDecision(file.name);
          if(decision==='skip-all'){
            skipAllDups=true;
            decision='skip';
          }

          if(decision!=='keep'){

            duplicates++;
            updateUploadEntry(qKey,{progress:100,status:'skipped'});

            continue;

          }

        }

        if(hash)batchHashes.add(hash);

        batchNames.add(nameKey);

        candidates.push({file,hash,legacyFingerprint,qKey});

      }

      // Upload and insert songs concurrently.

      const uploadStartedAt = performance.now();

      let uploadIndex=0;

      let completed=0;

      async function uploadWorker(){

        while(true){

          const i=uploadIndex++;

          if(i>=candidates.length)return;

          const {file,hash,legacyFingerprint,qKey}=candidates[i];

          const id=crypto.randomUUID();

          const path=`${session.user.id}/${id}-${file.name.replace(/[^\w.() -]/g,'_')}`;

          let storagePath=path;

          let cloudinaryUpload=false;

          try{

            updateUploadEntry(qKey,{progress:48,status:'uploading'});

            const storageStartedAt = performance.now();

            let up={error:null};

            const cloudinaryFormats=new Set(['mp3','m4a','aac','wav','ogg']);

            if(cloudinaryFormats.has(extOf(file.name).toLowerCase())){

              const formData=new FormData();

              formData.append('file',file);

              formData.append('upload_preset','isai_mazhai_upload');

              const response=await fetch(

                'https://api.cloudinary.com/v1_1/b5lm1ocx/video/upload',

                {method:'POST',body:formData}

              );

              const result=await response.json();

              if(!response.ok || !result.secure_url){

                throw new Error(result.error?.message||'Cloudinary upload failed.');

              }

              storagePath=result.secure_url;

              cloudinaryUpload=true;

            }else{

              up=await supabase.storage.from('music').upload(path,file,{

                contentType:file.type||'application/octet-stream',

                upsert:false

              });

            }

            console.log("[Import] Storage upload:", file.name, ((performance.now()-storageStartedAt)/1000).toFixed(2), "seconds");

            if(up.error){

              console.error("[Import] STORAGE ERROR:", file.name, up.error);

              failed++;
              updateUploadEntry(qKey,{progress:100,status:'error',error:up.error.message||'Storage upload failed'});

            }else{

              updateUploadEntry(qKey,{progress:82,status:'saving'});

              const id3=await extractId3FromFile(file).catch(()=>({}));
              const cleanedMeta=cleanTrackTitle(file.name,id3.artist||'',id3.album||'');
              if(id3.artworkDataUrl){
                await cacheLocalTrackArtwork(id,id3.artworkDataUrl);
              }

              const shareOnUpload=Boolean(sharingSupported && prefs.shareNewUploads);
              const row={

                id,

                user_id:session.user.id,

                title:id3.title||cleanedMeta.title||titleOf(file.name),

                artist:id3.artist||cleanedMeta.artist||null,

                album:id3.album||cleanedMeta.album||null,

                filename:file.name,

                duration:0,

                folder_id:destinationFolderId||null,

                storage_path:storagePath,

                fingerprint:hash?`sha256:${hash}`:legacyFingerprint,

                favorite:false,

                play_count:0,

                ...(shareOnUpload?{is_shared:true,owner_display_name:formatDisplayName(session.user)||null}:{})

              };

              const databaseStartedAt = performance.now();

              let ins=await supabase.from('songs').insert(row);
              if(ins.error && shareOnUpload && /is_shared|owner_display_name|column/i.test(ins.error.message||'')){
                setSharingSupported(false);
                const {is_shared:_isS,owner_display_name:_oName,...fallbackRow}=row;
                ins=await supabase.from('songs').insert(fallbackRow);
              }

              console.log("[Import] Database insert:", file.name, ((performance.now()-databaseStartedAt)/1000).toFixed(2), "seconds");

              if(ins.error){

                console.error("[Import] DATABASE ERROR:", file.name, ins.error);

                if(!cloudinaryUpload){

                  await supabase.storage.from('music').remove([path]);

                }

                failed++;
                updateUploadEntry(qKey,{progress:100,status:'error',error:ins.error.message||'Database insert failed'});

              }else{

                ok++;
                updateUploadEntry(qKey,{progress:100,status:'done'});

              }

            }

          }catch(error){

            console.error('Song upload failed:',file.name,error);

            failed++;
            updateUploadEntry(qKey,{progress:100,status:'error',error:error?.message||'Upload failed'});

          }

          completed++;

          setNotice(`Importing songs... ${completed}/${candidates.length} processed`);

        }

      }

      await Promise.all(

        Array.from({length:Math.min(6,candidates.length)},()=>uploadWorker())

      );

      console.log("[Import] All uploads + inserts:", ((performance.now()-uploadStartedAt)/1000).toFixed(2), "seconds");

      const refreshStartedAt = performance.now();

      await loadLibrary();

      console.log("[Import] Library refresh:", ((performance.now()-refreshStartedAt)/1000).toFixed(2), "seconds");

      console.log("[Import] Total upload pipeline:", ((performance.now()-importStartedAt)/1000).toFixed(2), "seconds");

      if(duplicates>0){

        setNotice(

          `Import complete: ${ok} uploaded, ${duplicates} duplicates skipped, ${failed} failed.`

        );

      }else{

        setNotice(`Import complete: ${ok} uploaded, ${failed} failed.`);

      }

    }catch(error){

      console.error('Bulk upload failed:',error);

      setNotice(`Import failed: ${error.message}`);

    }finally{

      setBusy(false);

    }

  }

  async function importZip(file){

    setBusy(true);

    const zipStartedAt = performance.now();

    try{

      if(!file.stream){

        throw new Error('Your browser does not support streaming ZIP imports. Please use Chrome or Edge.');

      }

      const extracted = [];

      const extractionTasks = [];

      const { Unzip, UnzipInflate } = await import('fflate');

      const unzip = new Unzip();

      unzip.register(UnzipInflate);

      unzip.onfile = entry => {

        if(!entry.name || entry.name.endsWith('/'))return;

        const filename = entry.name.split(/[\\/]/).pop();

        if(!filename || !audioTypes.has(extOf(filename)))return;

        const chunks = [];

        const task = new Promise((resolve,reject)=>{

          entry.ondata = (error,data,final)=>{

            if(error){

              reject(error);

              return;

            }

            if(data && data.length)chunks.push(data);

            if(final){

              try{

                const blob = new Blob(chunks,{

                  type:'application/octet-stream'

                });

                extracted.push(new File(

                  [blob],

                  filename,

                  {type:'application/octet-stream'}

                ));

                resolve();

              }catch(e){

                reject(e);

              }

            }

          };

          entry.start();

        });

        extractionTasks.push(task);

      };

      const reader = file.stream().getReader();

      let loaded = 0;

      let lastReported = 0;

      while(true){

        const {value,done} = await reader.read();

        if(value){

          loaded += value.length;

          unzip.push(value,false);

          if(loaded-lastReported >= 1024*1024){

            lastReported = loaded;

            setNotice(

              `Reading ZIP... ${Math.round(loaded/file.size*100)}%`

            );

          }

        }

        if(done){

          unzip.push(new Uint8Array(0),true);

          break;

        }

      }

      await Promise.all(extractionTasks);

      console.log("[Import] ZIP extraction:", ((performance.now()-zipStartedAt)/1000).toFixed(2), "seconds", "| Songs:", extracted.length);

      if(!extracted.length){

        setNotice('No supported audio files found in this ZIP.');

        setBusy(false);

        return;

      }

      setNotice(

        `${extracted.length} songs extracted. Checking duplicates and uploading...`

      );

      console.log("[Import] ZIP read + extraction complete. Starting upload pipeline.");

      await uploadFiles(extracted,uploadFolderId||null);

    }catch(e){

      console.error('Streaming ZIP import failed:',e);

      setNotice(`Could not import ZIP: ${e.message}`);

      setBusy(false);

    }

  }

async function addPublicSongToPlaylist(song){

  if(!session?.user?.id){

    setNotice("Please sign in to add songs to playlists.");

    return;

  }

  if(!playlists.length){

    setNotice("Create a playlist first.");

    return;

  }

  const choices = playlists.map((p,i)=>`${i+1}. ${p.name}`).join("\n");

  const answer = window.prompt("Choose a playlist by number:\n\n"+choices);

  if(answer===null)return;

  const index=Number(answer)-1;

  const playlist=playlists[index];

  if(!Number.isInteger(index)||!playlist){

    setNotice("Invalid playlist selection.");

    return;

  }

  const ids=Array.isArray(playlist.shared_song_ids)?playlist.shared_song_ids:[];

  if(ids.includes(song.id)){

    setNotice("Song already exists in this playlist.");

    return;

  }

  const next=[...ids,song.id];

  const {error}=await supabase.from("playlists")

    .update({shared_song_ids:next})

    .eq("id",playlist.id)

    .eq("user_id",session.user.id);

  if(error){setNotice(error.message);return;}

  setPlaylists(items=>items.map(p=>p.id===playlist.id?{...p,shared_song_ids:next}:p));

  setNotice(`Added "${song.title}" to ${playlist.name}.`);

}

async function togglePublicSongInPlaylist(song,p,remove=false){

  if(!session?.user?.id){

    setNotice("Please sign in to edit playlists.");

    return;

  }

  const ids=Array.isArray(p.shared_song_ids)?p.shared_song_ids:[];

  const next=remove

    ? ids.filter(id=>id!==song.id)

    : [...new Set([...ids,song.id])];

  const {error}=await supabase.from("playlists")

    .update({shared_song_ids:next})

    .eq("id",p.id)

    .eq("user_id",session.user.id);

  if(error){

    setNotice(error.message);

    return;

  }

  setPlaylists(items=>items.map(item=>

    item.id===p.id?{...item,shared_song_ids:next}:item

  ));

  setNotice(remove

    ? `"${song.title}" removed from ${p.name}.`

    : `"${song.title}" added to ${p.name}.`

  );

}

  async function getStudioFFmpeg(){
    if(ffmpegRef.current && ffmpegLoadedRef.current)return ffmpegRef.current;
    const {FFmpeg}=await import('@ffmpeg/ffmpeg');
    const {toBlobURL}=await import('@ffmpeg/util');
    const ffmpeg=ffmpegRef.current||new FFmpeg();
    ffmpegRef.current=ffmpeg;
    const baseURL='https://unpkg.com/@ffmpeg/core@0.12.10/dist/esm';
    await ffmpeg.load({
      coreURL:await toBlobURL(`${baseURL}/ffmpeg-core.js`,'text/javascript'),
      wasmURL:await toBlobURL(`${baseURL}/ffmpeg-core.wasm`,'application/wasm')
    });
    ffmpegLoadedRef.current=true;
    return ffmpeg;
  }

  async function prepareStudioFiles(fileList){
    const files=Array.from(fileList||[]);
    if(!files.length)return;
    setStudioBusy(true);
    setStudioStatus('Preparing selected files...');
    const audioExts=new Set(['mp3','m4a','aac','wav','flac','ogg','opus']);
    const videoExts=new Set(['mp4','mov','mkv','webm','avi','mpeg','mpg','m4v']);
    const prepared=[];
    try{
      for(let index=0;index<files.length;index++){
        const file=files[index];
        const ext=extOf(file.name);
        const base=file.name.replace(/\.[^.]+$/,'');
        if(audioExts.has(ext)){
          prepared.push({id:crypto.randomUUID(),name:file.name,file,status:'Ready'});
          continue;
        }
        if(!videoExts.has(ext)){
          setStudioStatus(`Skipped unsupported file: ${file.name}`);
          continue;
        }
        setStudioStatus(`Converting ${index+1}/${files.length}: ${file.name}`);
        const ffmpeg=await getStudioFFmpeg();
        const {fetchFile}=await import('@ffmpeg/util');
        const inputName=`input_${index}.${ext}`;
        const outputName=`converted_${index}.mp3`;
        await ffmpeg.writeFile(inputName,await fetchFile(file));
        const result=await ffmpeg.exec(['-i',inputName,'-vn','-codec:a','libmp3lame','-q:a','2',outputName]);
        if(result!==0)throw new Error(`Could not convert ${file.name}`);
        const data=await ffmpeg.readFile(outputName);
        const mp3=new File([data],`${base}.mp3`,{type:'audio/mpeg'});
        prepared.push({id:crypto.randomUUID(),name:mp3.name,file:mp3,status:'Converted to MP3'});
        await ffmpeg.deleteFile(inputName).catch(()=>{});
        await ffmpeg.deleteFile(outputName).catch(()=>{});
      }
      setStudioItems(previous=>[...previous,...prepared]);
      setStudioStatus(prepared.length?`${prepared.length} file(s) ready.`:'No supported files were processed.');
    }catch(error){
      console.error('Import Studio error:',error);
      setStudioStatus(`Processing failed: ${error?.message||error}`);
    }finally{
      setStudioBusy(false);
    }
  }

  function downloadStudioItem(item){
    if(!item?.file)return;
    const objectUrl=URL.createObjectURL(item.file);
    const link=document.createElement('a');
    link.href=objectUrl;
    link.download=item.name||'audio.mp3';
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(()=>URL.revokeObjectURL(objectUrl),1500);
  }

  async function downloadStudioZip(){
    if(!studioItems.length)return;
    setStudioBusy(true);
    try{
      const {zipSync}=await import('fflate');
      const entries={};
      for(let idx=0;idx<studioItems.length;idx++){
        const item=studioItems[idx];
        const name=item.name||`audio-${idx+1}.mp3`;
        entries[name]=new Uint8Array(await item.file.arrayBuffer());
      }
      const zipped=zipSync(entries,{level:0});
      const blob=new Blob([zipped],{type:'application/zip'});
      const objectUrl=URL.createObjectURL(blob);
      const link=document.createElement('a');
      link.href=objectUrl;
      link.download='isai-mazhai-imports.zip';
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(()=>URL.revokeObjectURL(objectUrl),1500);
      setStudioStatus('ZIP download started.');
    }catch(error){
      setStudioStatus(`ZIP failed: ${error?.message||error}`);
    }finally{
      setStudioBusy(false);
    }
  }

  async function saveStudioToLibrary(){
    const files=studioItems.map(item=>item.file).filter(Boolean);
    if(!files.length)return;
    await uploadFiles(files,uploadFolderId||null);
    setStudioItems([]);
    setStudioStatus('Library upload completed. Check the upload result above.');
  }

async function publishSongToGlobal(song){

    if(!session?.user?.id){

      setNotice("Please sign in to publish music.");

      return;

    }

    let uploadedPath = null;

    try {

      setNotice("Preparing song for Global Music...");

      const sourceUrl = await getSongPlaybackUrl(song);

      const response = await fetch(sourceUrl);

      if(!response.ok) throw new Error("Could not read the original audio file.");

      const blob = await response.blob();

      if(!blob.size) throw new Error("The audio file is empty.");

      const originalName = String(song.filename || song.title || "audio.mp3");

      const safeName = originalName.replace(/[^\w.-]+/g, "_");

      const storagePath = `${session.user.id}/${crypto.randomUUID()}-${safeName}`;

      const {error:uploadError} = await supabase.storage

        .from("public-music")

        .upload(storagePath, blob, {

          contentType: blob.type || "audio/mpeg",

          upsert: false

        });

      if(uploadError) throw uploadError;

      uploadedPath = storagePath;

      const {data:publicSong,error:insertError} = await supabase

        .from("shared_songs")

        .insert({

          created_by: session.user.id,

          title: song.title || originalName,

          artist: song.artist || null,

          album: song.album || null,

          filename: originalName,

          duration: song.duration || null,

          storage_path: storagePath,

          fingerprint: null

        })

        .select()

        .single();

      if(insertError) throw insertError;

      setPublicSongs(items=>[publicSong,...items]);

      setNotice("Song published successfully to Global Music!");

    } catch(error) {

      if(uploadedPath) {

        await supabase.storage.from("public-music").remove([uploadedPath]);

      }

      console.error("Global publishing failed:", error);

      setNotice(error.message || "Could not publish this song.");

    }

  }

  function recordPlayHistory(rawTrack){
    const track=normalizeQueueItem(rawTrack);
    if(!track)return;
    const entry={
      id:track.id,
      source:getTrackSource(track),
      title:track.title,
      artist:track.artist||'',
      artwork:track.artwork||'',
      youtubeId:track.youtubeId||null,
      isPlaylist:!!track.isPlaylist,
      audiusId:track.audiusId||null,
      _audiusBase:track._audiusBase||null,
      storage_path:track.storage_path||'',
      filename:track.filename||'',
      _isPublic:!!track._isPublic,
      _isOnline:!!track._isOnline,
      _source:track._source||getSourceBadgeLabel(track),
      duration:Number(track.duration)||0,
      playedAt:new Date().toISOString()
    };
    setHistoryItems(prev=>[entry,...prev.filter(item=>item.id!==entry.id)].slice(0,50));
    if(entry.source==='personal'){
      setRecentIds(old=>[track.id,...old.filter(id=>id!==track.id)].slice(0,20));
    }
  }

  async function cacheSongForOffline(song){
    if(!song || getTrackSource(song)!=='personal')return;
    try{
      setNotice(`Caching "${song.title||song.filename}" for offline playback...`);
      const sourceUrl=await getSongPlaybackUrl(song);
      const res=await fetch(sourceUrl);
      if(!res.ok)throw new Error('Download failed');
      const blob=await res.blob();
      const ok=await cacheOfflineAudio(song.id,blob);
      if(ok){
        setOfflineIds(ids=>ids.includes(song.id)?ids:[...ids,song.id]);
        setNotice(`Saved offline: ${song.title||song.filename}`);
      }else{
        setNotice('Offline caching is not supported in this browser.');
      }
    }catch(error){
      setNotice('Offline cache failed: '+(error?.message||error));
    }
  }

  function cancelFadeAnimation(){
    if(fadeRafRef.current){
      cancelAnimationFrame(fadeRafRef.current);
      fadeRafRef.current=null;
    }
  }

  function stopAudioDecks(clearUrl=false){
    cancelFadeAnimation();
    transitionRef.current=false;
    preloadedRef.current=null;
    preloadingRef.current=false;
    [audioA.current,audioB.current].forEach(deck=>{
      if(deck){
        try{deck.pause()}catch{}
      }
    });
    if(clearUrl){
      setUrl('');
    }
  }

  function stopYouTube(clearCurrent=false){
    if(ytProgressTimerRef.current){
      clearInterval(ytProgressTimerRef.current);
      ytProgressTimerRef.current=null;
    }
    if(ytPlayerRef.current){
      try{ytPlayerRef.current.destroy()}catch{}
      ytPlayerRef.current=null;
    }
    if(ytMountRef.current){
      ytMountRef.current.innerHTML='';
    }
    setYoutubeTrack(null);
    if(clearCurrent){
      setCurrent(null);
      setPlaying(false);
      publishPlaybackTime(0,true);
      setDuration(0);
    }
  }

  function stopSpotify(clearCurrent=false){
    setSpotifyTrack(null);
    if(clearCurrent){
      setCurrent(null);
      setPlaying(false);
      publishPlaybackTime(0,true);
      setDuration(0);
    }
  }

  function stopAllPlayback(clearCurrent=true){
    playSessionIdRef.current+=1;
    stopYouTube(false);
    stopSpotify(false);
    stopAudioDecks(true);
    setBufferedPercent(0);
    if(clearCurrent){
      setCurrent(null);
      setPlaying(false);
      publishPlaybackTime(0,true);
      setDuration(0);
    }
  }

  async function getSongPlaybackUrl(song){
    const src=getTrackSource(song);
    const storedPath=String(song?.storage_path||'');
    if(src==='archive' && !storedPath && song?.archiveId){
      return await resolveArchivePlaybackUrl(song.archiveId);
    }
    if(!navigator.onLine && song?.id && src==='personal'){
      const cachedBlob=await getOfflineAudioBlob(song.id);
      if(cachedBlob){
        if(offlineBlobUrlRef.current){
          try{URL.revokeObjectURL(offlineBlobUrlRef.current)}catch{}
        }
        const blobUrl=URL.createObjectURL(cachedBlob);
        offlineBlobUrlRef.current=blobUrl;
        return blobUrl;
      }
    }
    try{
      if(song?._isPublic){
        const {data,error}=supabase.storage.from('public-music').getPublicUrl(storedPath);
        if(error)throw error;
        return data.publicUrl;
      }
      if(/^https?:\/\//i.test(storedPath)){
        return storedPath;
      }
      const {data,error}=await supabase.storage
        .from('music')
        .createSignedUrl(storedPath,3600);
      if(error)throw error;
      return data.signedUrl;
    }catch(cloudError){
      if(song?.id && getTrackSource(song)==='personal'){
        const cachedBlob=await getOfflineAudioBlob(song.id);
        if(cachedBlob){
          if(offlineBlobUrlRef.current){
            try{URL.revokeObjectURL(offlineBlobUrlRef.current)}catch{}
          }
          const blobUrl=URL.createObjectURL(cachedBlob);
          offlineBlobUrlRef.current=blobUrl;
          return blobUrl;
        }
      }
      throw cloudError;
    }
  }

  async function startYouTubePlayback(track,sid){
    stopSpotify(false);
    stopAudioDecks(true);
    setBufferedPercent(0);

    if(currentRef.current?.id===track.id && ytPlayerRef.current && ytMountRef.current?.querySelector('iframe')){
      setPlaying(true);
      try{
        ytPlayerRef.current.playVideo();
        return;
      }catch{}
    }

    if(ytProgressTimerRef.current){
      clearInterval(ytProgressTimerRef.current);
      ytProgressTimerRef.current=null;
    }
    if(ytPlayerRef.current){
      try{ytPlayerRef.current.destroy()}catch{}
      ytPlayerRef.current=null;
    }
    if(ytMountRef.current){
      ytMountRef.current.innerHTML='';
    }

    setCurrent(track);
    setYoutubeTrack(track);
    setPlaying(true);
    publishPlaybackTime(0,true);
    setDuration(Number(track.duration)||0);
    recordPlayHistory(track);

    try{
      const YT=await loadYouTubeIframeApi();
      await new Promise(resolve=>requestAnimationFrame(()=>resolve()));
      if(sid!==playSessionIdRef.current || !ytMountRef.current)return;

      ytMountRef.current.innerHTML='';
      const slot=document.createElement('div');
      ytMountRef.current.appendChild(slot);

      const playerConfig={
        width:'100%',
        height:'100%',
        playerVars:{
          autoplay:1,
          playsinline:1,
          rel:0,
          modestbranding:1
        },
        events:{
          onReady:event=>{
            if(sid!==playSessionIdRef.current)return;
            try{
              if(mutedRef.current)event.target.mute();
              else event.target.unMute();
              event.target.setVolume(mutedRef.current?0:Math.round(volumeRef.current*100));
              if(typeof event.target.setPlaybackRate==='function'){
                event.target.setPlaybackRate(speedRef.current);
              }
              event.target.playVideo();
              const dur=Number(event.target.getDuration?.()||0);
              if(dur>0)setDuration(dur);
            }catch{}
          },
          onStateChange:event=>{
            if(sid!==playSessionIdRef.current)return;
            const state=event.data;
            if(state===YT.PlayerState.PLAYING){
              stopAudioDecks(false);
              setPlaying(true);
              const dur=Number(event.target.getDuration?.()||0);
              if(dur>0)setDuration(dur);
              if(ytProgressTimerRef.current)clearInterval(ytProgressTimerRef.current);
              ytProgressTimerRef.current=setInterval(()=>{
                if(sid!==playSessionIdRef.current || !ytPlayerRef.current)return;
                try{
                  const t=Number(ytPlayerRef.current.getCurrentTime?.()||0);
                  const d=Number(ytPlayerRef.current.getDuration?.()||0);
                  if(Number.isFinite(t))publishPlaybackTime(t);
                  if(d>0)setDuration(d);
                }catch{}
              },500);
            }else if(state===YT.PlayerState.PAUSED){
              if(ytProgressTimerRef.current){
                clearInterval(ytProgressTimerRef.current);
                ytProgressTimerRef.current=null;
              }
              setPlaying(false);
            }else if(state===YT.PlayerState.ENDED){
              if(ytProgressTimerRef.current){
                clearInterval(ytProgressTimerRef.current);
                ytProgressTimerRef.current=null;
              }
              if(repeatModeRef.current==='one' && !track.isPlaylist){
                try{
                  event.target.seekTo(0,true);
                  event.target.playVideo();
                  return;
                }catch{}
              }
              handleTrackEndedRef.current();
            }
          },
          onError:event=>{
            if(sid!==playSessionIdRef.current)return;
            if(ytProgressTimerRef.current){
              clearInterval(ytProgressTimerRef.current);
              ytProgressTimerRef.current=null;
            }
            setPlaying(false);
            const code=event?.data;
            const reason=code===101||code===150
              ?'This track is restricted from embedded playback.'
              :code===100
                ?'This YouTube track is unavailable or removed.'
                :'YouTube playback failed. Try another track.';
            if(smartQueueRef.current.length>0){
              setNotice(`${reason} Skipping to next track in queue...`);
              setTimeout(()=>{
                if(sid===playSessionIdRef.current)handleTrackEndedRef.current();
              },900);
            }else{
              setNotice(reason);
            }
          }
        }
      };

      if(track.isPlaylist){
        playerConfig.playerVars.listType='playlist';
        playerConfig.playerVars.list=track.youtubeId;
      }else{
        playerConfig.videoId=track.youtubeId;
      }

      ytPlayerRef.current=new YT.Player(slot,playerConfig);
    }catch(error){
      if(sid===playSessionIdRef.current){
        setPlaying(false);
        setNotice(error?.message||'Could not start YouTube player.');
      }
    }
  }

  function startSpotifyPlayback(track){
    stopYouTube(false);
    stopAudioDecks(true);
    setBufferedPercent(0);
    setCurrent(track);
    setSpotifyTrack(track);
    setPlaying(true);
    publishPlaybackTime(0,true);
    setDuration(Number(track.duration)||0);
    recordPlayHistory(track);
    setNotice('Loaded in Official Spotify Embed. Full-track vs preview playback depends on your Spotify login & account.');
  }

  async function playSong(rawSong){
    if(!rawSong)return;
    const enriched=(!rawSong.artwork && localArtMap[rawSong.id])
      ? {...rawSong,artwork:localArtMap[rawSong.id]}
      : rawSong;
    const song=normalizeQueueItem(enriched);
    const src=getTrackSource(song);

    if(currentRef.current?.id===song.id && src!=='youtube' && src!=='spotify'){
      const activeAudio=audio.current;
      if(activeAudio && activeAudio.src && !activeAudio.ended && activeAudio.currentTime>0){
        if(activeAudio.paused){
          stopYouTube(false);
          stopSpotify(false);
          activeAudio.play().then(()=>setPlaying(true)).catch(()=>setPlaying(false));
        }else{
          activeAudio.pause();
          setPlaying(false);
        }
        return;
      }
    }

    setAbA(null);
    setAbB(null);
    setBufferedPercent(0);
    const sid=++playSessionIdRef.current;

    if(src==='youtube'){
      await startYouTubePlayback(song,sid);
      return;
    }

    if(src==='spotify'){
      startSpotifyPlayback(song);
      return;
    }

    stopYouTube(false);
    stopSpotify(false);
    stopAudioDecks(false);

    let audioUrl;
    try{
      audioUrl=await getSongPlaybackUrl(song);
    }catch(error){
      if(sid===playSessionIdRef.current){
        setPlaying(false);
        setNotice(error?.message||'Unable to load audio stream.');
      }
      return;
    }

    if(sid!==playSessionIdRef.current)return;

    const oldA=audioA.current;
    const oldB=audioB.current;
    if(oldA){oldA.pause();oldA.volume=mutedRef.current?0:volumeRef.current;}
    if(oldB){oldB.pause();oldB.volume=0;}

    activeDeckRef.current=0;
    audio.current=oldA;
    setCurrent(song);
    setUrl(audioUrl);
    setPlaying(true);
    publishPlaybackTime(0,true);
    setDuration(Number(song.duration)||0);

    recordPlayHistory(song);

    if(getTrackSource(song)==='personal' && isOwnedSong(song) && supabase){
      const playedAt=new Date().toISOString();
      supabase.from('songs').update({
        play_count:(song.play_count||0)+1,
        last_played_at:playedAt
      }).eq('id',song.id).then(()=>{});
      setSongs(old=>old.map(item=>item.id===song.id?{
        ...item,
        play_count:(item.play_count||0)+1,
        last_played_at:playedAt
      }:item));
    }

    setTimeout(()=>{
      if(sid!==playSessionIdRef.current)return;
      const player=audioA.current;
      if(!player)return;
      audio.current=player;
      player.src=audioUrl;
      player.volume=mutedRef.current?0:volumeRef.current;
      player.playbackRate=speedRef.current;
      player.load();
      player.play().catch(err=>{
        if(sid===playSessionIdRef.current){
          setPlaying(false);
          if(err?.name!=='AbortError'){
            setNotice('Stream unavailable or blocked by browser autoplay. Press Play to retry.');
          }
        }
      });
    },80);
  }

  function togglePlayPause(){
    if(!currentRef.current)return;
    const src=getTrackSource(currentRef.current);
    if(src==='youtube'){
      const yt=ytPlayerRef.current;
      if(!yt)return;
      try{
        if(playing)yt.pauseVideo();
        else{
          stopAudioDecks(false);
          stopSpotify(false);
          yt.playVideo();
        }
      }catch{}
      return;
    }
    if(src==='spotify'){
      setNotice('Use the Play / Pause button directly inside the Official Spotify Embed.');
      return;
    }
    if(playing){
      audio.current?.pause();
      setPlaying(false);
    }else{
      stopYouTube(false);
      stopSpotify(false);
      audio.current?.play().catch(()=>{
        setPlaying(false);
        setNotice('Could not resume playback.');
      });
      setPlaying(true);
    }
  }

  function seekUnified(time){
    publishPlaybackTime(time,true);
    const src=getTrackSource(currentRef.current);
    if(src==='youtube'){
      try{ytPlayerRef.current?.seekTo?.(time,true)}catch{}
    }else if(src==='spotify'){
      setNotice('Seeking is controlled inside the Official Spotify Embed.');
    }else if(audio.current){
      audio.current.currentTime=time;
    }
  }

  function playNextInQueue(rawItem){
    const item=normalizeQueueItem(rawItem);
    if(!item)return;
    preloadedRef.current=null;
    setSmartQueue(items=>[item,...items.filter(x=>x.id!==item.id)]);
    triggerFlyToQueue(typeof document!=='undefined'?document.activeElement:null,item.artwork||rawItem?.artwork);
    addToast({message:`Playing next: ${item.title}`,variant:'success'});
  }

  function addToQueue(rawItem){
    const item=normalizeQueueItem(rawItem);
    if(!item)return;
    preloadedRef.current=null;
    const exists=smartQueueRef.current.some(x=>x.id===item.id);
    if(exists){
      addToast({message:`Already in queue: ${item.title}`,variant:'info'});
      return;
    }
    setSmartQueue(items=>items.some(x=>x.id===item.id)?items:[...items,item]);
    triggerFlyToQueue(typeof document!=='undefined'?document.activeElement:null,item.artwork||rawItem?.artwork);
    addToast({message:`Added to queue: ${item.title}`,variant:'success'});
  }

  function removeFromQueue(index){
    const removed=smartQueueRef.current[index];
    preloadedRef.current=null;
    setSmartQueue(items=>items.filter((_,i)=>i!==index));
    if(removed){
      addToast({
        message:`Removed "${removed.title}" from queue.`,
        variant:'info',
        undoLabel:'Undo',
        onUndo:()=>{
          preloadedRef.current=null;
          setSmartQueue(items=>{
            if(items.some(x=>x.id===removed.id))return items;
            const next=[...items];
            next.splice(Math.min(index,next.length),0,removed);
            return next;
          });
        }
      });
    }
  }

  function moveQueueItem(fromIndex,toIndex){
    preloadedRef.current=null;
    setSmartQueue(items=>{
      if(fromIndex<0||fromIndex>=items.length||toIndex<0||toIndex>=items.length||fromIndex===toIndex){
        return items;
      }
      const next=[...items];
      const [moved]=next.splice(fromIndex,1);
      next.splice(toIndex,0,moved);
      return next;
    });
  }

  function shuffleQueue(){
    preloadedRef.current=null;
    setSmartQueue(items=>{
      if(items.length<2)return items;
      const next=[...items];
      for(let i=next.length-1;i>0;i--){
        const j=Math.floor(Math.random()*(i+1));
        [next[i],next[j]]=[next[j],next[i]];
      }
      return next;
    });
    addToast({message:'Queue shuffled.',variant:'info'});
  }

  function clearQueue(){
    const previous=[...smartQueueRef.current];
    if(!previous.length)return;
    preloadedRef.current=null;
    setSmartQueue([]);
    addToast({
      message:'Queue cleared.',
      variant:'info',
      undoLabel:'Undo',
      onUndo:()=>{
        preloadedRef.current=null;
        setSmartQueue(previous);
      }
    });
  }

  async function restoreLibraryBackup(event){

    const file=event.target.files?.[0];

    if(!file)return;

    try{

      setBackupBusy(true);

      const backup=JSON.parse(await file.text());

      if(backup.app!=='Isai Mazhai' ||

         !Array.isArray(backup.songs) ||

         !Array.isArray(backup.folders) ||

         !Array.isArray(backup.playlists)){

        throw new Error('Invalid Isai Mazhai backup file.');

      }

      const restoreRows=rows=>rows.map(row=>({

        ...row,

        user_id:session.user.id

      }));

      if(backup.folders.length){

        const result=await supabase.from('folders')

          .upsert(restoreRows(backup.folders),{onConflict:'id'});

        if(result.error)throw result.error;

      }

      if(backup.songs.length){

        const result=await supabase.from('songs')

          .upsert(restoreRows(backup.songs),{onConflict:'id'});

        if(result.error)throw result.error;

      }

      if(backup.playlists.length){

        const result=await supabase.from('playlists')

          .upsert(restoreRows(backup.playlists),{onConflict:'id'});

        if(result.error)throw result.error;

      }

      await loadLibrary();

      setNotice('Backup restored. Existing records were merged.');

    }catch(error){

      setNotice('Restore failed: '+error.message);

    }finally{

      setBackupBusy(false);

      event.target.value='';

    }

  }

  function saveDiary(){

    const entryText=diaryText.trim();

    if(!entryText){

      setNotice('Write a memory before saving.');

      return;

    }

    const item={

      id:Date.now().toString(),

      mood:diaryMood,

      entry:entryText,

      song_id:current?.id||null,

      song_title:current?.title||'',

      artist:current?.artist||'',

      created_at:new Date().toISOString()

    };

    setDiaryEntries(old=>{

      const updated=[item,...old];

      try{localStorage.setItem('im-diary',JSON.stringify(updated))}

      catch(error){setNotice('Could not save diary: '+error.message)}

      return updated;

    });

    setDiaryText('');

    setNotice('Music memory saved.');

  }

  async function downloadCurrentSong(){
    if(!current){
      setNotice('Play a song first.');
      return;
    }
    if(getTrackSource(current)==='youtube'){
      setNotice('YouTube tracks play through the official player and cannot be downloaded.');
      return;
    }
    if(getTrackSource(current)==='audius'){
      setNotice('Use the Save button in Online Music for artist-authorized Audius downloads.');
      return;
    }
    if(!url){
      setNotice('Play a library song first.');
      return;
    }

    try{

      setBackupBusy(true);

      const response=await fetch(url);

      if(!response.ok)throw new Error('Download failed.');

      const blob=await response.blob();

      const objectUrl=URL.createObjectURL(blob);

      const link=document.createElement('a');

      link.href=objectUrl;

      link.download=current.filename||current.title||'isai-mazhai-song';

      document.body.appendChild(link);

      link.click();

      link.remove();

      setTimeout(()=>URL.revokeObjectURL(objectUrl),1000);

      setNotice('Song download started.');

    }catch(error){

      setNotice('Download failed: '+error.message);

    }finally{

      setBackupBusy(false);

    }

  }

  function startSmartMix(){
    const getSeedMatches=()=>{
      if(!current)return [];
      const words=value=>String(value||'').toLowerCase()
        .replace(/[^a-z0-9 ]/g,' ').split(/\s+/).filter(word=>word.length>2);
      const currentWords=new Set(words(current.title));
      return songs.filter(song=>!song.deleted_at && song.id!==current.id)
        .map(song=>{
          let score=0;
          if(current.artist && song.artist &&
            current.artist.trim().toLowerCase()===song.artist.trim().toLowerCase())score+=10;
          if(current.album && song.album &&
            current.album.trim().toLowerCase()===song.album.trim().toLowerCase())score+=6;
          const songWords=words(song.title);
          score+=songWords.filter(word=>currentWords.has(word)).length*2;
          if(song.favorite)score+=1;
          if(recentIds.includes(song.id))score+=0.5;
          score+=Math.min(Number(song.play_count)||0,20)*0.05;
          return {song,score};
        })
        .filter(item=>item.score>0)
        .sort((a,b)=>b.score-a.score)
        .map(item=>item.song)
        .slice(0,12);
    };

    const ranked=current
      ? getSeedMatches()
      : songs.filter(song=>!song.deleted_at && !song.favorite===false)
          .sort((a,b)=>(Number(b.play_count)||0)-(Number(a.play_count)||0));

    const pool=ranked.length?ranked:

      songs.filter(song=>!song.deleted_at && song.id!==current?.id)

        .sort((a,b)=>(Number(b.play_count)||0)-(Number(a.play_count)||0));

    if(!pool.length){

      setNotice('Add more songs to start Smart DJ.');

      return;

    }

    const first=pool[0];

    setSmartQueue(pool.slice(1));

    setShuffle(false);

    playSong(first);

    setNotice('Smart DJ started - recommendations queued.');

  }

  async function exportLibraryBackup(){

    try{

      setBackupBusy(true);

      const backup={

        app:'Isai Mazhai',

        version:1,

        exportedAt:new Date().toISOString(),

        songs,

        folders,

        playlists

      };

      const blob=new Blob(

        [JSON.stringify(backup,null,2)],

        {type:'application/json'}

      );

      const link=document.createElement('a');

      const objectUrl=URL.createObjectURL(blob);

      link.href=objectUrl;

      link.download='isai-mazhai-backup-'+new Date().toISOString().slice(0,10)+'.json';

      document.body.appendChild(link);

      link.click();

      link.remove();

      URL.revokeObjectURL(objectUrl);

      setNotice('Library metadata backup downloaded.');

    }catch(error){

      setNotice('Backup failed: '+error.message);

    }finally{

      setBackupBusy(false);

    }

  }

  function playStep(direction){
    const queued=smartQueueRef.current;
    if(direction>0 && queued.length){
      const [next,...remaining]=queued;
      preloadedRef.current=null;
      setSmartQueue(remaining);
      playSong(next);
      return;
    }

    const active=currentRef.current;
    if(getTrackSource(active)==='youtube' && active?.isPlaylist && ytPlayerRef.current){
      try{
        if(direction>0 && typeof ytPlayerRef.current.nextVideo==='function'){
          ytPlayerRef.current.nextVideo();
          return;
        }
        if(direction<0 && typeof ytPlayerRef.current.previousVideo==='function'){
          ytPlayerRef.current.previousVideo();
          return;
        }
      }catch{}
    }

    const list=visibleRef.current;
    if(!list.length){
      if(direction>0 && repeatModeRef.current==='all' && active){
        playSong(active);
      }
      return;
    }

    const index=list.findIndex(song=>song.id===active?.id);
    let nextIndex=index+direction;

    if(shuffleRef.current && list.length>1){
      const choices=list.filter(song=>song.id!==active?.id);
      const chosen=choices[Math.floor(Math.random()*choices.length)];
      if(chosen)playSong(chosen);
      return;
    }

    if(repeatModeRef.current==='all'){
      if(nextIndex<0)nextIndex=list.length-1;
      if(nextIndex>=list.length)nextIndex=0;
    }

    if(nextIndex>=0 && nextIndex<list.length)playSong(list[nextIndex]);
  }

  function getNextTransitionSong(){
    const queued=smartQueueRef.current;
    if(queued.length){
      const q=queued[0];
      return songs.find(s=>s.id===q.id)||q;
    }

    const list=visibleRef.current;
    if(!list.length)return null;

    const active=currentRef.current;
    const idx=list.findIndex(s=>s.id===active?.id);

    if(shuffleRef.current && list.length>1){
      const choices=list.filter(s=>s.id!==active?.id);
      return choices[Math.floor(Math.random()*choices.length)]||null;
    }

    let n=idx+1;
    if(n>=list.length){
      if(repeatModeRef.current==='all')n=0;
      else return null;
    }

    return list[n]||null;
  }

  async function preloadNextTrack(){
    const mode=transitionModeRef.current;
    if(preloadingRef.current || preloadedRef.current || transitionRef.current)return;
    if(mode==='off' || (abA!==null && abB!==null))return;
    const curSrc=getTrackSource(currentRef.current);
    if(curSrc==='youtube' || curSrc==='spotify')return;

    const song=getNextTransitionSong();
    const nextSrc=getTrackSource(song);
    if(!song || nextSrc==='youtube' || nextSrc==='spotify')return;

    const target=activeDeckRef.current===0?audioB.current:audioA.current;
    if(!target)return;

    preloadingRef.current=true;
    try{
      const audioUrl=await getSongPlaybackUrl(song);
      if(transitionRef.current)return;
      target.pause();
      target.src=audioUrl;
      target.volume=0;
      target.playbackRate=speedRef.current;
      target.load();
      preloadedRef.current={
        song:normalizeQueueItem(song),
        url:audioUrl,
        deck:activeDeckRef.current===0?1:0
      };
    }catch(error){
      console.warn('Next track preload skipped:',error?.message||error);
    }finally{
      preloadingRef.current=false;
    }
  }

  async function startDeckTransition(next,durationMs){
    if(!next || transitionRef.current)return;
    const nextSrc=getTrackSource(next.song);
    if(nextSrc==='youtube' || nextSrc==='spotify')return;

    const target=next.deck===0?audioA.current:audioB.current;
    const old=audio.current;
    if(!target || !old || target.readyState<2)return;

    const allowFade=transitionModeRef.current==='crossfade' && crossfadeSecondsRef.current>0 && durationMs>0;
    const effectiveDuration=allowFade?durationMs:0;

    cancelFadeAnimation();
    transitionRef.current=true;
    target.currentTime=0;
    const masterVolume=mutedRef.current?0:volumeRef.current;
    target.volume=effectiveDuration>0?0:masterVolume;
    target.playbackRate=speedRef.current;

    if(effectiveDuration<=0){
      old.pause();
      old.currentTime=0;
      old.volume=masterVolume;
    }

    try{
      await target.play();
    }catch(error){
      transitionRef.current=false;
      return;
    }

    activeDeckRef.current=next.deck;
    audio.current=target;
    setSmartQueue(items=>items.filter(song=>song.id!==next.song.id));
    setCurrent(next.song);
    setUrl(next.url);
    publishPlaybackTime(0,true);
    setDuration(target.duration||0);
    setPlaying(true);

    recordPlayHistory(next.song);

    if(getTrackSource(next.song)==='personal' && isOwnedSong(next.song) && supabase){
      const playedAt=new Date().toISOString();
      supabase.from('songs').update({
        play_count:(next.song.play_count||0)+1,
        last_played_at:playedAt
      }).eq('id',next.song.id).then(()=>{});
      setSongs(items=>items.map(item=>item.id===next.song.id?{
        ...item,
        play_count:(item.play_count||0)+1,
        last_played_at:playedAt
      }:item));
    }

    preloadedRef.current=null;

    if(effectiveDuration<=0){
      target.volume=masterVolume;
      transitionRef.current=false;
      return;
    }

    const started=performance.now();
    const fadeFrame=()=>{
      if(transitionModeRef.current!=='crossfade' || !transitionRef.current){
        cancelFadeAnimation();
        old.pause();
        old.currentTime=0;
        old.volume=masterVolume;
        target.volume=masterVolume;
        transitionRef.current=false;
        return;
      }
      const progress=Math.min(1,(performance.now()-started)/effectiveDuration);
      old.volume=masterVolume*(1-progress);
      target.volume=masterVolume*progress;
      if(progress<1){
        fadeRafRef.current=requestAnimationFrame(fadeFrame);
      }else{
        fadeRafRef.current=null;
        old.pause();
        old.currentTime=0;
        old.volume=0;
        target.volume=masterVolume;
        transitionRef.current=false;
      }
    };
    fadeRafRef.current=requestAnimationFrame(fadeFrame);
  }

  function handleAudioProgress(event){
    if(event.currentTarget!==audio.current)return;
    const player=event.currentTarget;
    const time=player.currentTime;
    publishPlaybackTime(time);

    if(player.duration>0 && player.buffered?.length){
      try{
        const end=player.buffered.end(player.buffered.length-1);
        setBufferedPercent(Math.min(100,Math.max(0,(end/player.duration)*100)));
      }catch{}
    }

    if(abA!==null && abB!==null && abB>abA && time>=abB){
      player.currentTime=abA;
      return;
    }

    const mode=transitionModeRef.current;
    const cfSec=crossfadeSecondsRef.current;
    const remaining=(player.duration||0)-time;
    if(mode!=='off' && player.duration>0 && remaining>0 && remaining<=Math.max(10,cfSec+8)){
      preloadNextTrack();
    }

    if(
      mode==='crossfade' &&
      cfSec>0 &&
      remaining<=cfSec &&
      preloadedRef.current
    ){
      startDeckTransition(preloadedRef.current,cfSec*1000);
    }else if(
      mode==='gapless' &&
      player.duration>0 &&
      remaining>0 &&
      remaining<=0.06 &&
      preloadedRef.current &&
      repeatModeRef.current!=='one'
    ){
      startDeckTransition(preloadedRef.current,0);
    }
  }

  function handleSongEnded(){
    if(transitionRef.current)return;

    if(repeatModeRef.current==='one'){
      if(getTrackSource(currentRef.current)==='youtube'){
        try{
          ytPlayerRef.current?.seekTo?.(0,true);
          ytPlayerRef.current?.playVideo?.();
        }catch{}
      }else if(audio.current){
        audio.current.currentTime=0;
        audio.current.play().catch(()=>setPlaying(false));
      }
      return;
    }

    const next=preloadedRef.current;
    if(next && transitionModeRef.current!=='off' && getTrackSource(currentRef.current)!=='youtube'){
      const nextDeck=next.deck===0?audioA.current:audioB.current;
      if(nextDeck && nextDeck.readyState>=2){
        startDeckTransition(next,0);
        return;
      }
      console.warn('[Player] Preloaded track not ready. Using normal playback.');
    }

    const queued=smartQueueRef.current;
    if(queued.length){
      const [nextQueued,...remaining]=queued;
      setSmartQueue(remaining);
      playSong(nextQueued);
      return;
    }

    const song=getNextTransitionSong();
    if(song){
      playSong(song);
    }else if(repeatModeRef.current==='all' && currentRef.current){
      playSong(currentRef.current);
    }else{
      setPlaying(false);
    }
  }
  handleTrackEndedRef.current=handleSongEnded;

  useEffect(()=>{
    if(url && audio.current && !eqNodesRef.current){
      setupEqualizer();
    }
  },[url]);

  useEffect(()=>{
    const nodes=eqNodesRef.current;
    if(!nodes?.filters)return;
    nodes.filters.forEach((filter,idx)=>{
      filter.gain.value=eqEnabled?(Number(eqBands[idx])||0):0;
    });
  },[eqEnabled,eqBands]);

  useEffect(()=>{
    if(typeof navigator==='undefined'||!('mediaSession' in navigator))return;
    const ms=navigator.mediaSession;
    try{
      if(!current){
        ms.metadata=null;
        ms.playbackState='none';
        return;
      }
      const cleaned=cleanTrackTitle(current.title||current.filename,current.artist||'',current.album||'');
      const artUrl=current.artwork||getCachedTrackArtwork(current);
      if(typeof window.MediaMetadata==='function'){
        ms.metadata=new window.MediaMetadata({
          title:cleaned.title,
          artist:cleaned.artist||'Isai Mazhai',
          album:cleaned.album||'Isai Mazhai Cloud',
          artwork:artUrl?[{src:artUrl}]:[]
        });
      }
      ms.playbackState=playing?'playing':'paused';
      if(typeof ms.setPositionState==='function'&&Number.isFinite(duration)&&duration>0){
        ms.setPositionState({
          duration,
          playbackRate:speed||1,
          position:Math.min(duration,Math.max(0,getPlaybackTime()||0))
        });
      }
    }catch{}
  },[current?.id,current?.title,current?.artist,current?.artwork,playing,duration,speed]);

  useEffect(()=>{
    if(typeof navigator==='undefined'||!('mediaSession' in navigator))return;
    const ms=navigator.mediaSession;
    const handlers=[
      ['play',()=>shortcutActionsRef.current.togglePlayPause?.()],
      ['pause',()=>shortcutActionsRef.current.togglePlayPause?.()],
      ['previoustrack',()=>shortcutActionsRef.current.playStep?.(-1)],
      ['nexttrack',()=>shortcutActionsRef.current.playStep?.(1)],
      ['seekto',details=>{
        if(typeof details?.seekTime==='number'){
          shortcutActionsRef.current.seekUnified?.(details.seekTime);
        }
      }]
    ];
    handlers.forEach(([action,handler])=>{
      try{ms.setActionHandler(action,handler);}catch{}
    });
    return ()=>{
      handlers.forEach(([action])=>{
        try{ms.setActionHandler(action,null);}catch{}
      });
    };
  },[]);

  function setupEqualizer(){
    if(!audioA.current || !audioB.current || eqNodesRef.current)return;
    try{
      const AudioContextClass=window.AudioContext||window.webkitAudioContext;
      if(!AudioContextClass)throw new Error('Web Audio is not supported.');
      const context=new AudioContextClass();
      const sourceA=context.createMediaElementSource(audioA.current);
      const sourceB=context.createMediaElementSource(audioB.current);

      const filters=EQ_BAND_FREQS.map((freq,idx)=>{
        const filter=context.createBiquadFilter();
        filter.type=idx===0?'lowshelf':(idx===EQ_BAND_FREQS.length-1?'highshelf':'peaking');
        filter.frequency.value=freq;
        if(filter.type==='peaking')filter.Q.value=1.2;
        filter.gain.value=eqEnabled?(Number(eqBands[idx])||0):0;
        return filter;
      });

      const analyser=context.createAnalyser();
      analyser.fftSize=64;
      analyser.smoothingTimeConstant=0.82;
      analyserNodeRef.current=analyser;

      sourceA.connect(filters[0]);
      sourceB.connect(filters[0]);
      for(let i=0;i<filters.length-1;i++){
        filters[i].connect(filters[i+1]);
      }
      filters[filters.length-1].connect(analyser);
      analyser.connect(context.destination);

      audioContextRef.current=context;
      eqNodesRef.current={filters,analyser};
      context.resume().catch(()=>{});
    }catch(error){
      setNotice('Equalizer unavailable: '+error.message);
    }
  }

  function startSleepTimer(minutes){
    setSleepMinutes(minutes);
    if(sleepTimerRef.current)clearTimeout(sleepTimerRef.current);
    if(minutes>0){
      sleepTimerRef.current=setTimeout(()=>{
        if(audio.current)audio.current.pause();
        try{ytPlayerRef.current?.pauseVideo?.()}catch{}
        setPlaying(false);
        setSleepMinutes(0);
        setNotice('Sleep timer finished.');
      },minutes*60*1000);
    }
  }

  async function toggleFav(song){
    if(!song)return;
    if(!isOwnedSong(song)){
      const exists=sharedFavIds.includes(song.id);
      const nextIds=exists?sharedFavIds.filter(id=>id!==song.id):[...sharedFavIds,song.id];
      saveSharedFavIds(nextIds);
      return;
    }

    const next=!song.favorite;

    const {error}=await supabase.from('songs').update({favorite:next}).eq('id',song.id);

    if(error)setNotice(error.message);

    else{
      setSongs(v=>v.map(s=>s.id===song.id?{...s,favorite:next}:s));
      setSharedSongs(v=>v.map(s=>s.id===song.id?{...s,favorite:next}:s));
    }

  }

  async function runSongUpdateInChunks(ids,patch,label='Updating'){
    const CHUNK=50;
    let done=0;
    const succeededIds=[];
    const failedIds=[];
    let errorMessage='';
    setBulkProgress({done:0,total:ids.length,label});
    try{
      for(let i=0;i<ids.length;i+=CHUNK){
        const slice=ids.slice(i,i+CHUNK);
        const {error}=await supabase.from('songs').update(patch).in('id',slice);
        if(error){
          failedIds.push(...slice);
          if(!errorMessage)errorMessage=error.message||'Update failed';
        }else{
          succeededIds.push(...slice);
        }
        done+=slice.length;
        setBulkProgress({done,total:ids.length,label});
      }
      return {succeededIds,failedIds,errorMessage};
    }finally{
      setBulkProgress(null);
    }
  }

  async function executeShareSongs(rawIds,nextShared){
    if(!sharingSupported){
      setNotice("Sharing isn't set up yet.");
      return;
    }
    const targetIds=Array.isArray(rawIds)?rawIds:[];
    const ownedTargets=targetIds.filter(id=>{
      const s=songs.find(x=>x.id===id)||sharedSongs.find(x=>x.id===id);
      return s&&isOwnedSong(s);
    });
    const skipped=targetIds.length-ownedTargets.length;
    if(!ownedTargets.length){
      setNotice(skipped>0?`${skipped} skipped (not yours).`:'No owned songs selected.');
      return;
    }
    const ownerName=nextShared?(formatDisplayName(session?.user)||null):null;
    const prevSongs=songs;
    const prevShared=sharedSongs;

    setSongs(list=>list.map(s=>ownedTargets.includes(s.id)?{...s,is_shared:nextShared,owner_display_name:ownerName}:s));
    if(nextShared){
      const newlyShared=prevSongs
        .filter(s=>ownedTargets.includes(s.id)&&!s.deleted_at)
        .map(s=>({...s,is_shared:true,owner_display_name:ownerName,_isShared:true,_isOwner:true}));
      setSharedSongs(prev=>{
        const map=new Map(prev.map(x=>[x.id,x]));
        newlyShared.forEach(x=>map.set(x.id,x));
        return Array.from(map.values());
      });
    }else{
      setSharedSongs(prev=>prev.filter(s=>!ownedTargets.includes(s.id)));
    }

    const res=await runSongUpdateInChunks(ownedTargets,{is_shared:nextShared,owner_display_name:ownerName},nextShared?'Sharing songs':'Removing from shared');
    if(res.failedIds.length){
      if(/is_shared|owner_display_name|column/i.test(res.errorMessage)){
        setSongs(prevSongs);
        setSharedSongs(prevShared);
        setSharingSupported(false);
        setNotice("Sharing isn't set up yet.");
        return;
      }
      const failSet=new Set(res.failedIds);
      const prevMap=new Map(prevSongs.map(s=>[s.id,s]));
      setSongs(list=>list.map(s=>failSet.has(s.id)?(prevMap.get(s.id)||s):s));
      setSharedSongs(prevShared);
      setSelectedSongIds(new Set(res.failedIds));
    }else{
      setSelectedSongIds(new Set());
      setSelectionMode(false);
      lastSelectedIndexRef.current=null;
    }

    if(res.succeededIds.length>0){
      const baseMsg=nextShared
        ? `Shared ${res.succeededIds.length} song(s) in Shared Library.`
        : `Removed ${res.succeededIds.length} song(s) from Shared Library.`;
      setNotice(`${baseMsg}${skipped>0?` ${skipped} skipped (not yours).`:''}${res.failedIds.length?` ${res.failedIds.length} failed.`:''}`);
    }else{
      setNotice(res.errorMessage||'Could not update sharing state.');
    }
  }

  function requestShareSongs(ids,nextShared){
    if(!sharingSupported){
      setNotice("Sharing isn't set up yet.");
      return;
    }
    const targetIds=Array.isArray(ids)?ids:[ids].filter(Boolean);
    const ownedCount=targetIds.filter(id=>{
      const s=songs.find(x=>x.id===id)||sharedSongs.find(x=>x.id===id);
      return s&&isOwnedSong(s);
    }).length;
    const skipped=targetIds.length-ownedCount;
    if(!ownedCount){
      setNotice(skipped>0?`${skipped} skipped (not yours).`:'Select one of your uploaded songs first.');
      return;
    }
    if(!nextShared){
      executeShareSongs(targetIds,false);
      return;
    }
    setDialog({type:'confirmShare',ids:targetIds,nextShared:true,ownedCount,skipped});
  }

  async function deleteSong(song){

    const stamp=new Date().toISOString();

    const {error}=await supabase.from('songs').update({deleted_at:stamp}).eq('id',song.id);

    if(error){setNotice(error.message);return}

    setSongs(v=>v.map(s=>s.id===song.id?{...s,deleted_at:stamp}:s));
    setSharedSongs(v=>v.filter(s=>s.id!==song.id));

    if(current?.id===song.id){stopAllPlayback(true)}

    setDialog(null);

    addToast({
      message:`Moved "${song.title||song.filename}" to Recently Deleted.`,
      variant:'info',
      ttl:6000,
      undoLabel:'Undo',
      onUndo:()=>restoreSong(song)
    });

  }

  async function restoreSong(song){

    const {error}=await supabase.from('songs').update({deleted_at:null}).eq('id',song.id);

    if(error)setNotice(error.message);

    else{

      setSongs(v=>v.map(s=>s.id===song.id?{...s,deleted_at:null}:s));
      if(song.is_shared){
        setSharedSongs(v=>v.some(x=>x.id===song.id)?v:[{...song,deleted_at:null,_isShared:true,_isOwner:isOwnedSong(song)},...v]);
      }

      setNotice('Song restored to your library.');

    }

  }

  async function permanentlyDelete(song){

    const {error}=await supabase.from('songs').delete().eq('id',song.id);

    if(error){setNotice(error.message);return}

    const {removed,kept}=await removeUnreferencedStorageObjects(supabase,song,[...songs,...sharedSongs]);

    setSongs(v=>v.filter(s=>s.id!==song.id));
    setSharedSongs(v=>v.filter(s=>s.id!==song.id));

    if(kept.length>0){
      setNotice('Song record permanently deleted. Audio file kept because another copy still uses it.');
    }else if(removed.length>0){
      setNotice('Song record and unreferenced audio file permanently deleted.');
    }else{
      setNotice('Song record permanently deleted.');
    }

  }

  async function addFolder(){

    setDialog({type:'folder',isPublic:true});

    setDialogText('');

  }

  async function saveFolder(){

    const name=dialogText.trim();

    if(!name)return;

    const pendingMoveIds=Array.isArray(dialog?.pendingBulkMoveIds)?dialog.pendingBulkMoveIds:null;

    const {data,error}=await supabase.from('folders').insert({

      user_id:session.user.id,

      name,

      is_public:dialog?.isPublic!==false

    }).select().single();

    if(error)setNotice(error.message);

    else{
      setDialog(null);
      if(data?.id && pendingMoveIds?.length){
        await bulkMoveIds(pendingMoveIds,data.id,data.name||name);
      }
      await loadLibrary();
    }

  }

  function openFolderRename(targetFolder){
    if(!targetFolder)return;
    setDialog({type:'renameFolder',folder:targetFolder,error:''});
    setDialogText(targetFolder.name||'');
  }

  async function saveFolderRename(){
    const target=dialog?.folder;
    if(!target)return;
    if(!session?.user?.id){
      setDialog(d=>({...d,error:'Please sign in to rename folders.'}));
      return;
    }
    if(target.user_id && target.user_id!==session.user.id){
      setDialog(d=>({...d,error:'Only the folder owner can rename this folder.'}));
      return;
    }
    const name=dialogText.trim();
    if(!name){
      setDialog(d=>({...d,error:'Folder name cannot be empty.'}));
      return;
    }
    if(name===target.name){
      setDialog(null);
      return;
    }
    const duplicate=folders.some(f=>
      f.id!==target.id &&
      (!f.user_id || f.user_id===session.user.id) &&
      String(f.name||'').trim().toLowerCase()===name.toLowerCase()
    );
    if(duplicate){
      setDialog(d=>({...d,error:'A folder with this name already exists.'}));
      return;
    }
    const {data:updated,error}=await supabase
      .from('folders')
      .update({name})
      .eq('id',target.id)
      .eq('user_id',session.user.id)
      .select()
      .single();
    if(error){
      setDialog(d=>({...d,error:error.message||'Could not rename folder.'}));
      return;
    }
    if(!updated){
      setDialog(d=>({...d,error:'Folder could not be updated. Check folder permissions.'}));
      return;
    }
    setFolders(items=>items.map(f=>f.id===target.id?{...f,name:updated.name||name}:f));
    setPublicFolders(items=>items.map(f=>f.id===target.id?{...f,name:updated.name||name}:f));
    setDialog(null);
    setNotice(`Folder renamed to "${updated.name||name}".`);
  }

  async function addPlaylist(){

    const name=playlistName.trim();

    if(!name)return;

    const {error}=await supabase.from('playlists').insert({

      user_id:session.user.id,name,song_ids:[]

    });

    if(error)setNotice(error.message);

    else{setPlaylistName('');await loadLibrary();setNotice('Playlist created.')}

  }

  function preparePlaylistShare(p){

    const items=(p.song_ids||[])

      .map(id=>songs.find(song=>song.id===id))

      .filter(Boolean);

    const list=items.length

      ? items.map((song,i)=>`${i+1}. ${song.title||song.filename}${song.artist?' - '+song.artist:''}`).join("\n")

      : "No songs in this playlist yet.";

    const content=`Isai Mazhai - ${p.name}\n\n${list}\n\nShared from Isai Mazhai`;

    setDialogText(content);

    setDialog({type:"playlistShare",playlist:p});

  }

  async function sharePlaylistContent(){

    try{

      if(navigator.share){

        await navigator.share({

          title:`Isai Mazhai - ${dialog?.playlist?.name||"Playlist"}`,

          text:dialogText

        });

      }else if(navigator.clipboard?.writeText){

        await navigator.clipboard.writeText(dialogText);

        setNotice("Playlist details copied.");

      }else{

        setNotice("Sharing is not supported in this browser.");

      }

    }catch(error){

      if(error?.name!=="AbortError")setNotice("Could not share playlist details.");

    }

  }

  async function savePlaylistRename(){

    const name=dialogText.trim();

    if(!name||!dialog?.playlist)return;

    const {error}=await supabase.from('playlists').update({name}).eq('id',dialog.playlist.id);

    if(error)setNotice(error.message);

    else{setPlaylists(v=>v.map(p=>p.id===dialog.playlist.id?{...p,name}:p));setNotice('Playlist renamed.')}

    setDialog(null);

  }

  async function deletePlaylist(p){

    const {error}=await supabase.from('playlists').delete().eq('id',p.id);

    if(error)setNotice(error.message);

    else{

      setPlaylists(v=>v.filter(x=>x.id!==p.id));

      if(folder===`playlist:${p.id}`)setFolder('all');

      setNotice('Playlist deleted. Your songs are safe.');

    }

    setDialog(null);

  }

  async function saveSongEdit(){

    if(!selectedSong)return;

    const updates={

      title:editTitle.trim()||selectedSong.title,

      artist:editArtist.trim()||null,

      album:editAlbum.trim()||null,

      notes:editNotes,

      lyrics:editLyrics

    };

    const {error}=await supabase.from('songs').update(updates).eq('id',selectedSong.id);

    if(error)setNotice(error.message);

    else{

      setSongs(v=>v.map(s=>s.id===selectedSong.id?{...s,...updates}:s));

      if(current?.id===selectedSong.id)setCurrent(v=>({...v,...updates}));

      setNotice('Song details saved.');

    }

    setDialog(null);setSelectedSong(null);

  }

  function openSongEdit(song){

    setSelectedSong(song);

    setEditTitle(song.title||'');

    setEditArtist(song.artist||'');

    setEditAlbum(song.album||'');

    setEditNotes(song.notes||'');

    setEditLyrics(song.lyrics||'');

    setDialog({type:'editSong'});

    setMenuSong(null);

  }

  async function addSongToPlaylist(song,p,remove=false){
    const ownSong=isOwnedSong(song);
    const col=ownSong?'song_ids':'shared_song_ids';
    const ids=Array.isArray(p[col])?p[col]:[];
    const next=remove?ids.filter(id=>id!==song.id):[...new Set([...ids,song.id])];
    const {error}=await supabase.from('playlists').update({[col]:next}).eq('id',p.id);
    if(error){setNotice(error.message);return;}
    setPlaylists(v=>v.map(x=>x.id===p.id?{...x,[col]:next}:x));
    if(remove){
      addToast({
        message:`Removed "${song.title||song.filename}" from ${p.name}.`,
        variant:'info',
        undoLabel:'Undo',
        onUndo:()=>addSongToPlaylist(song,{...p,[col]:next},false)
      });
    }else{
      setNotice(`Added to "${p.name}".`);
    }
  }

  async function addFolderToSong(song,folderId){

    const {error}=await supabase.from('songs').update({folder_id:folderId||null}).eq('id',song.id);

    if(error)setNotice(error.message);

    else{

      setSongs(v=>v.map(s=>s.id===song.id?{...s,folder_id:folderId||null}:s));

      setNotice('Song folder updated.');

    }

  }

  function startSongLongPress(e,song){

    if(e.pointerType!=='touch'||e.target.closest('button,input'))return;

    clearTimeout(longPressTimerRef.current);

    longPressTimerRef.current=setTimeout(()=>{

      suppressSongClickRef.current=true;

      setSelectionMode(true);

      setSelectedSongIds(current=>{
        if(current instanceof Set && current.has(song.id))return current;
        const next=new Set(current);
        next.add(song.id);
        return next;
      });

    },450);

  }

  function cancelSongLongPress(){

    clearTimeout(longPressTimerRef.current);

    longPressTimerRef.current=null;

  }

  function handleSongClickCapture(e){

    if(suppressSongClickRef.current){

      e.preventDefault();

      e.stopPropagation();

      suppressSongClickRef.current=false;

    }

  }

  function notifyPublic(message){

    if(typeof setNotice==='function')setNotice(message); else window.alert(message);

  }

  async function togglePublicFolderSong(song,targetFolder){

    if(!session?.user?.id){notifyPublic('Please sign in to manage public folders.');return;}

    const exists=publicFolderSongs.some(l=>l.folder_id===targetFolder.id&&l.shared_song_id===song.id);

    if(exists){

      const {data,error}=await supabase.from('public_folder_songs').delete()

        .eq('folder_id',targetFolder.id).eq('shared_song_id',song.id).select();

      if(error){notifyPublic(error.message);return;}

      if(!data||!data.length){notifyPublic('You are not allowed to remove this song from that folder.');return;}

      setPublicFolderSongs(items=>items.filter(l=>!(l.folder_id===targetFolder.id&&l.shared_song_id===song.id)));

      notifyPublic('Removed from '+targetFolder.name+'.');

      return;

    }

    const row={folder_id:targetFolder.id,shared_song_id:song.id,added_by:session.user.id};

    const {error}=await supabase.from('public_folder_songs').insert(row);

    if(error){notifyPublic(error.code==='23505'?'Already in that folder.':error.message);return;}

    setPublicFolderSongs(items=>[...items,row]);

    notifyPublic('Added to '+targetFolder.name+'.');

  }

  async function moveSongToFolder(song,folderId){

    const target=folderId||null;

    const {data,error}=await supabase.from('songs').update({folder_id:target}).eq('id',song.id).select('id');

    if(error){notifyPublic('Move failed: '+error.message);return;}

    if(!data||!data.length){notifyPublic('Move failed: not allowed (check the songs update policy in Supabase).');return;}

    setSongs(items=>items.map(x=>x.id===song.id?{...x,folder_id:target}:x));

    const f=folders.find(x=>x.id===target);

    notifyPublic(target?('Moved to '+(f?f.name:'folder')+'.'):'Removed from folder.');

  }

  function openAddSongsPanel(){

    setAddSongsOpen(true);

    setMobileNavOpen(false);

  }

  function folderNotice(message){

    if(typeof setNotice==='function')setNotice(message); else window.alert(message);

  }

  function currentFolderId(){

    return (typeof folder==='string'&&folder.startsWith('folder:'))?folder.slice(7):'';

  }

  function handleAddSongsClick(){

    const fid=currentFolderId();

    const fo=folders.find(x=>x.id===fid);

    if(fid&&fo&&!fo.is_public){

      setPickerSel([]);setPickerSearch('');setPickerOpen(true);

    }else if(typeof openAddSongsPanel==='function'){

      openAddSongsPanel();

    }

  }

  async function addPickedSongsToFolder(){

    const fid=currentFolderId();

    if(!fid||!pickerSel.length)return;

    const ids=[...pickerSel];

    const {data,error}=await supabase.from('songs').update({folder_id:fid}).in('id',ids).select('id');

    if(error){folderNotice('Add failed: '+error.message);return;}

    if(!data||!data.length){folderNotice('Add failed: not allowed (check the songs update policy in Supabase).');return;}

    const ok=new Set(data.map(x=>x.id));

    setSongs(items=>items.map(x=>ok.has(x.id)?{...x,folder_id:fid}:x));

    setPickerOpen(false);setPickerSel([]);

    folderNotice(ok.size+(ok.size===1?' song added.':' songs added.'));

  }

  async function deleteCurrentFolder(){

    const fid=currentFolderId();

    const fo=folders.find(x=>x.id===fid);

    if(!fid||!fo)return;

    if(!window.confirm('Delete folder "'+fo.name+'"? Your songs stay in the library, they just leave this folder.'))return;

    const up=await supabase.from('songs').update({folder_id:null}).eq('folder_id',fid);

    if(up.error){folderNotice('Delete failed: '+up.error.message);return;}

    const {data,error}=await supabase.from('folders').delete().eq('id',fid).select('id');

    if(error){folderNotice('Delete failed: '+error.message);return;}

    if(!data||!data.length){folderNotice('Delete failed: not allowed (check the folders delete policy in Supabase).');return;}

    setSongs(items=>items.map(x=>x.folder_id===fid?{...x,folder_id:null}:x));

    setFolders(items=>items.filter(x=>x.id!==fid));

    setFolder('all');

    folderNotice('Folder deleted.');

  }

  async function assignSongFolder(song,folderId){

    const target=folderId||null;

    const note=m=>{if(typeof setNotice==='function')setNotice(m);else window.alert(m)};

    const {data,error}=await supabase.from('songs').update({folder_id:target}).eq('id',song.id).select('id');

    if(error){note('Failed: '+error.message);return;}

    if(!data||!data.length){note('Failed: not allowed (check the songs update policy in Supabase).');return;}

    setSongs(items=>items.map(x=>x.id===song.id?{...x,folder_id:target}:x));

    const fo=folders.find(x=>x.id===target);

    note(target?('Added to '+(fo?fo.name:'folder')+'.'):'Removed from folder.');

  }

  function openAddTo(song,kind){

    setAddToSearch('');

    setAddTo({id:song.id,kind});

    setMenuSong(null);

  }

  function isMyFolder(x){

    return !x.user_id||x.user_id===session?.user?.id;

  }

  async function deleteFolderById(folderId){

    if(!session?.user?.id){

      setNotice('Please sign in to delete folders.');

      return;

    }

    const target=folders.find(f=>f.id===folderId);

    if(!target || target.user_id!==session.user.id){

      setNotice('Only the folder owner can delete this folder.');

      return;

    }

    // Detach personal songs first. Their audio records are preserved.

    const {error: songError}=await supabase

      .from('songs')

      .update({folder_id:null})

      .eq('folder_id',folderId)

      .eq('user_id',session.user.id);

    if(songError){

      setNotice('Could not safely detach songs: '+songError.message);

      return;

    }

    // Remove only folder membership links, never shared song records.

    const {error: linkError}=await supabase

      .from('public_folder_songs')

      .delete()

      .eq('folder_id',folderId);

    if(linkError){

      setNotice('Could not remove folder links: '+linkError.message);

      return;

    }

    const {data:deletedRows,error}=await supabase

      .from('folders')

      .delete()

      .eq('id',folderId)

      .eq('user_id',session.user.id)

      .select('id');

    if(error){

      setNotice('Folder deletion failed: '+error.message);

      return;

    }

    if(!deletedRows || deletedRows.length===0){

      setNotice('Folder was not deleted. Check Supabase DELETE permissions.');

      return;

    }

    setSongs(items=>items.map(song=>song.folder_id===folderId?{...song,folder_id:null}:song));

    setFolders(items=>items.filter(f=>f.id!==folderId));

    setPublicFolders(items=>items.filter(f=>f.id!==folderId));

    setPublicFolderSongs(items=>items.filter(link=>link.folder_id!==folderId));

    if(folder===`folder:${folderId}`) setFolder('all');

    setNotice(`Folder "${target.name}" deleted. Your songs are safe in the library.`);

  }

  function clearSelection(){
    setSelectedSongIds(new Set());
    lastSelectedIndexRef.current=null;
  }

  function exitSelectionMode(){
    setSelectedSongIds(new Set());
    setSelectionMode(false);
    setBulkPicker(null);
    setBulkMoreOpen(false);
    lastSelectedIndexRef.current=null;
  }

  function openBulkPicker(mode,overrideSongs=null){
    const targetSongs=Array.isArray(overrideSongs)?overrideSongs:getSelectedVisibleSongs();
    if(!targetSongs.length){
      setNotice('Select at least one song first.');
      return;
    }
    setBulkPickerSearch('');
    setBulkPickerNewName('');
    setBulkMoreOpen(false);
    setBulkPicker({mode,songs:targetSongs});
  }

  function navigateLibraryFolder(nextFolder){
    setFolder(nextFolder);
    setActivePage('library');
    updatePref('lastFolder',nextFolder);
    updatePref('lastPage','library');
    setOnlineMusicOpen(false);
    setJamOpen(false);
    setAddSongsOpen(false);
    exitSelectionMode();
    if(typeof window!=='undefined'){
      window.scrollTo({top:0,behavior:'auto'});
    }
    setMobileNavOpen(false);
  }

  function toggleSongSelection(id,index,nativeEvent){
    const currentVisible=Array.isArray(visibleRef.current)?visibleRef.current:[];
    if(nativeEvent?.shiftKey && Number.isInteger(index) && Number.isInteger(lastSelectedIndexRef.current) && currentVisible.length>0){
      const start=Math.max(0,Math.min(lastSelectedIndexRef.current,index));
      const end=Math.min(currentVisible.length-1,Math.max(lastSelectedIndexRef.current,index));
      const rangeIds=currentVisible.slice(start,end+1).map(s=>s.id);
      setSelectedSongIds(current=>{
        const next=new Set(current);
        rangeIds.forEach(r=>next.add(r));
        return next;
      });
      lastSelectedIndexRef.current=index;
      return;
    }
    if(Number.isInteger(index))lastSelectedIndexRef.current=index;
    setSelectedSongIds(current=>{
      const next=new Set(current);
      if(next.has(id))next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function selectAllVisible(){
    setSelectedSongIds(new Set(visible.map(song=>song.id)));
  }

  function toggleSelectVisible(){
    const ids=visible.map(song=>song.id);
    const selSet=selectedSongIds instanceof Set?selectedSongIds:new Set(selectedSongIds);
    const allSelected=ids.length>0&&ids.every(id=>selSet.has(id));
    setSelectedSongIds(current=>{
      const next=new Set(current);
      if(allSelected){
        ids.forEach(id=>next.delete(id));
      }else{
        ids.forEach(id=>next.add(id));
      }
      return next;
    });
  }

  function getSelectedVisibleSongs(){
    const selSet=selectedSongIds instanceof Set?selectedSongIds:new Set(selectedSongIds);
    return visible.filter(song=>selSet.has(song.id));
  }

  function bulkPlaySelected(){
    const picked=getSelectedVisibleSongs();
    if(!picked.length)return;
    const queued=picked.slice(1).map(normalizeQueueItem).filter(Boolean);
    preloadedRef.current=null;
    if(queued.length)setSmartQueue(queued);
    playSong(picked[0]);
    setBulkMoreOpen(false);
    setNotice(`Playing ${picked.length} selected song(s).`);
  }

  function bulkPlayNextSelected(){
    const picked=getSelectedVisibleSongs();
    if(!picked.length)return;
    const normalized=picked.map(normalizeQueueItem).filter(Boolean);
    setSmartQueue(prev=>[...normalized,...prev]);
    setBulkMoreOpen(false);
    setNotice(`${normalized.length} song(s) set to play next.`);
  }

  function bulkAddToQueueSelected(){
    const picked=getSelectedVisibleSongs();
    if(!picked.length)return;
    const normalized=picked.map(normalizeQueueItem).filter(Boolean);
    setSmartQueue(prev=>[...prev,...normalized]);
    setBulkMoreOpen(false);
    setNotice(`Added ${normalized.length} song(s) to queue.`);
  }

  async function bulkDownloadSelected(){
    const picked=getSelectedVisibleSongs();
    if(!picked.length)return;
    const downloadable=picked.filter(s=>{
      const src=getTrackSource(s);
      return (src==='personal'||src==='global'||src==='archive')&&!s._isOnline;
    });
    const skipped=picked.length-downloadable.length;
    if(!downloadable.length){
      setNotice('Selected streaming tracks cannot be downloaded directly.');
      return;
    }
    setBulkMoreOpen(false);
    setNotice(`Starting download for ${downloadable.length} track(s)...${skipped>0?` (${skipped} skipped)`:''}`);
    for(let i=0;i<downloadable.length;i++){
      await downloadSongFile(downloadable[i]);
      if(i<downloadable.length-1)await new Promise(r=>setTimeout(r,260));
    }
  }

  async function bulkRestoreIds(ids){
    if(!ids.length)return;
    const idSet=new Set(ids);
    const prevSongs=songs;
    setSongs(current=>current.map(song=>idSet.has(song.id)?{...song,deleted_at:null}:song));
    const res=await runSongUpdateInChunks(ids,{deleted_at:null},'Restoring songs');
    if(res.failedIds.length){
      const failSet=new Set(res.failedIds);
      const prevMap=new Map(prevSongs.map(s=>[s.id,s]));
      setSongs(current=>current.map(s=>failSet.has(s.id)?(prevMap.get(s.id)||s):s));
    }
    if(res.succeededIds.length){
      const okSet=new Set(res.succeededIds);
      const restoredShared=prevSongs.filter(s=>okSet.has(s.id)&&s.is_shared).map(s=>({...s,deleted_at:null,_isShared:true,_isOwner:true}));
      if(restoredShared.length){
        setSharedSongs(prev=>{
          const map=new Map(prev.map(x=>[x.id,x]));
          restoredShared.forEach(x=>map.set(x.id,x));
          return Array.from(map.values());
        });
      }
      setNotice(`${res.succeededIds.length} song(s) restored.${res.failedIds.length?` ${res.failedIds.length} failed.`:''}`);
    }else{
      setNotice(res.errorMessage||'Restore failed.');
    }
  }

  async function bulkFavoriteSelected(){
    const picked=getSelectedVisibleSongs();
    if(!picked.length)return;
    const nextFav=!picked.every(s=>isSongFavouritedByUser(s,sharedFavIds));
    const ownedIds=picked.filter(s=>isOwnedSong(s)).map(s=>s.id);
    const otherIds=picked.filter(s=>!isOwnedSong(s)).map(s=>s.id);

    if(otherIds.length){
      const nextSharedFavs=nextFav
        ? [...new Set([...sharedFavIds,...otherIds])]
        : sharedFavIds.filter(id=>!otherIds.includes(id));
      saveSharedFavIds(nextSharedFavs);
    }

    if(ownedIds.length){
      const ownedSet=new Set(ownedIds);
      const prevSongs=songs;
      const prevShared=sharedSongs;
      setSongs(current=>current.map(song=>ownedSet.has(song.id)?{...song,favorite:nextFav}:song));
      setSharedSongs(current=>current.map(song=>ownedSet.has(song.id)?{...song,favorite:nextFav}:song));
      const res=await runSongUpdateInChunks(ownedIds,{favorite:nextFav},nextFav?'Adding favourites':'Removing favourites');
      if(res.failedIds.length){
        const failSet=new Set(res.failedIds);
        const prevMap=new Map(prevSongs.map(s=>[s.id,s]));
        setSongs(current=>current.map(s=>failSet.has(s.id)?(prevMap.get(s.id)||s):s));
        setSharedSongs(prevShared);
        setSelectedSongIds(new Set(res.failedIds));
        setNotice(`${res.succeededIds.length} updated, ${res.failedIds.length} failed.`);
        return;
      }
    }

    exitSelectionMode();
    setNotice(`${picked.length} song(s) ${nextFav?'added to Favourites':'removed from Favourites'}.`);
  }

  async function saveInlineSongMetadata(song,fields){
    if(!song||!isOwnedSong(song))return;
    const nextTitle=String(fields.title||'').trim()||(song.title||song.filename);
    const nextArtist=String(fields.artist||'').trim()||null;
    const nextAlbum=String(fields.album||'').trim()||null;
    const {error}=await supabase.from('songs').update({
      title:nextTitle,
      artist:nextArtist,
      album:nextAlbum
    }).eq('id',song.id);
    if(error){setNotice(error.message);return;}
    setSongs(list=>list.map(x=>x.id===song.id?{...x,title:nextTitle,artist:nextArtist,album:nextAlbum}:x));
    setSharedSongs(list=>list.map(x=>x.id===song.id?{...x,title:nextTitle,artist:nextArtist,album:nextAlbum}:x));
    setEditingSongId(null);
    setNotice(`Updated "${nextTitle}".`);
  }

  async function executeBulkDelete(ownedIds,skipped=0){
    if(!ownedIds.length)return;
    const ownedSet=new Set(ownedIds);
    const stamp=new Date().toISOString();
    const prevSongs=songs;
    const prevShared=sharedSongs;
    setSongs(current=>current.map(song=>ownedSet.has(song.id)?{...song,deleted_at:stamp}:song));
    setSharedSongs(current=>current.filter(song=>!ownedSet.has(song.id)));

    const res=await runSongUpdateInChunks(ownedIds,{deleted_at:stamp},'Moving to Recently Deleted');
    const okSet=new Set(res.succeededIds);
    const failSet=new Set(res.failedIds);
    if(failSet.size>0){
      const prevMap=new Map(prevSongs.map(s=>[s.id,s]));
      setSongs(current=>current.map(s=>failSet.has(s.id)?(prevMap.get(s.id)||s):s));
      setSharedSongs(prevShared.filter(s=>!okSet.has(s.id)));
      setSelectedSongIds(new Set(res.failedIds));
    }else{
      exitSelectionMode();
    }

    if(current&&okSet.has(current.id)){stopAllPlayback(true)}
    if(!res.succeededIds.length){
      setNotice(res.errorMessage||'Delete failed.');
      return;
    }

    addToast({
      message:`Moved ${res.succeededIds.length} song(s) to Recently Deleted.${skipped>0?` ${skipped} skipped (not yours).`:''}${res.failedIds.length?` ${res.failedIds.length} failed.`:''}`,
      variant:res.failedIds.length?'error':'info',
      ttl:6000,
      undoLabel:'Undo',
      onUndo:()=>bulkRestoreIds(res.succeededIds)
    });
  }

  function bulkDeleteSelected(){
    const picked=getSelectedVisibleSongs();
    if(!picked.length)return;
    const ownedIds=picked.filter(s=>isOwnedSong(s)).map(s=>s.id);
    const skipped=picked.length-ownedIds.length;
    if(!ownedIds.length){
      setNotice(skipped>0?`${skipped} skipped (not yours).`:'No owned songs selected.');
      return;
    }
    setBulkMoreOpen(false);
    setDialog({type:'confirmBulkDelete',ids:ownedIds,count:ownedIds.length,skipped});
  }

  async function bulkRestoreSelected(){
    const ids=getSelectedVisibleSongs().filter(s=>s.deleted_at&&isOwnedSong(s)).map(s=>s.id);
    if(!ids.length)return;
    if(!window.confirm(`Restore ${ids.length} selected song(s) to your library?`))return;
    await bulkRestoreIds(ids);
    exitSelectionMode();
  }

  async function bulkPermanentlyDeleteSelected(){
    const targetSongs=getSelectedVisibleSongs().filter(s=>s.deleted_at&&isOwnedSong(s));
    const ids=targetSongs.map(s=>s.id);
    if(!ids.length)return;
    if(!window.confirm(`Permanently delete ${ids.length} selected song record(s)? Audio files still used by copies will stay safe.`))return;

    const CHUNK=50;
    const prevSongs=songs;
    const succeededSongs=[];
    const failedIds=[];
    setBulkProgress({done:0,total:ids.length,label:'Deleting records'});
    try{
      let done=0;
      for(let i=0;i<ids.length;i+=CHUNK){
        const slice=ids.slice(i,i+CHUNK);
        const {error}=await supabase.from('songs').delete().in('id',slice);
        if(error){
          failedIds.push(...slice);
        }else{
          const sliceSet=new Set(slice);
          succeededSongs.push(...targetSongs.filter(s=>sliceSet.has(s.id)));
        }
        done+=slice.length;
        setBulkProgress({done,total:ids.length,label:'Deleting records'});
      }
      if(succeededSongs.length>0){
        const okSet=new Set(succeededSongs.map(s=>s.id));
        const nextSongs=prevSongs.filter(song=>!okSet.has(song.id));
        await removeUnreferencedStorageObjects(supabase,succeededSongs,[...prevSongs,...sharedSongs]);
        setSongs(nextSongs);
        setSharedSongs(curr=>curr.filter(song=>!okSet.has(song.id)));
      }
      if(failedIds.length){
        setSelectedSongIds(new Set(failedIds));
        setNotice(`${succeededSongs.length} deleted, ${failedIds.length} failed.`);
      }else{
        exitSelectionMode();
        setNotice(`${succeededSongs.length} song record(s) permanently deleted.`);
      }
    }finally{
      setBulkProgress(null);
    }
  }

  async function bulkCopySongsToFolder(sourceSongs,folderId,folderLabel=''){
    const rawList=(Array.isArray(sourceSongs)?sourceSongs:[]).filter(Boolean);
    if(!rawList.length||!session?.user?.id)return;
    const normalizedFolder=folderId||null;
    const targetName=folderLabel||(normalizedFolder?(folders.find(f=>f.id===normalizedFolder)?.name||'folder'):'My Library');

    const copyable=rawList.filter(s=>s.storage_path && !/^https?:\/\//i.test(String(s.storage_path)) && getTrackSource(s)==='personal');
    const uncopyable=rawList.length-copyable.length;
    if(!copyable.length){
      setNotice('Only uploaded cloud library tracks can be copied by reference to folders.');
      return;
    }

    const existingPaths=new Set(
      songs
        .filter(s=>!s.deleted_at&&(s.folder_id||null)===normalizedFolder&&s.storage_path)
        .map(s=>s.storage_path)
    );
    const seenBatchPaths=new Set();
    const toCopy=[];
    let alreadyCount=0;
    for(const s of copyable){
      if(existingPaths.has(s.storage_path)||seenBatchPaths.has(s.storage_path)){
        alreadyCount++;
      }else{
        seenBatchPaths.add(s.storage_path);
        toCopy.push(s);
      }
    }

    if(!toCopy.length){
      setNotice(`${alreadyCount} already in "${targetName}".`);
      setBulkPicker(null);
      return;
    }

    const CHUNK=50;
    const createdRows=[];
    const failedSourceIds=[];
    let done=0;
    let firstErr='';
    setBulkPicker(null);
    setBulkProgress({done:0,total:toCopy.length,label:'Copying songs'});

    try{
      for(let i=0;i<toCopy.length;i+=CHUNK){
        const slice=toCopy.slice(i,i+CHUNK);
        const rows=slice.map(s=>({
          id:crypto.randomUUID(),
          user_id:session.user.id,
          title:s.title||s.filename||'Untitled',
          artist:s.artist||null,
          album:s.album||null,
          filename:s.filename||null,
          duration:Number(s.duration)||0,
          folder_id:normalizedFolder,
          storage_path:s.storage_path,
          fingerprint:s.fingerprint||null,
          notes:s.notes||null,
          lyrics:s.lyrics||null,
          favorite:false,
          play_count:0,
          is_shared:false
        }));
        const {data,error}=await supabase.from('songs').insert(rows).select();
        if(error){
          failedSourceIds.push(...slice.map(s=>s.id));
          if(!firstErr)firstErr=error.message||'Copy failed';
        }else{
          const inserted=Array.isArray(data)&&data.length?data:rows;
          createdRows.push(...inserted);
        }
        done+=slice.length;
        setBulkProgress({done,total:toCopy.length,label:'Copying songs'});
      }
    }finally{
      setBulkProgress(null);
    }

    if(createdRows.length>0){
      setSongs(prev=>[...createdRows,...prev]);
    }
    if(failedSourceIds.length>0){
      setSelectedSongIds(new Set(failedSourceIds));
    }else if(selectionMode){
      exitSelectionMode();
    }

    if(!createdRows.length){
      setNotice(firstErr||'Could not copy selected songs.');
      return;
    }

    const createdIds=createdRows.map(r=>r.id);
    const parts=[`${createdRows.length} copied to "${targetName}"`];
    if(alreadyCount>0)parts.push(`${alreadyCount} already there`);
    if(uncopyable>0)parts.push(`${uncopyable} skipped`);
    if(failedSourceIds.length>0)parts.push(`${failedSourceIds.length} failed`);

    addToast({
      message:parts.join(', ')+'.',
      variant:failedSourceIds.length?'error':'success',
      ttl:6000,
      undoLabel:'Undo',
      onUndo:async()=>{
        for(let i=0;i<createdIds.length;i+=50){
          await supabase.from('songs').delete().in('id',createdIds.slice(i,i+50));
        }
        const rmSet=new Set(createdIds);
        setSongs(prev=>prev.filter(s=>!rmSet.has(s.id)));
        setNotice('Copy undone.');
      }
    });
  }

  async function bulkMoveIds(rawIds,folderId,folderLabel=''){
    const picked=rawIds.map(id=>visible.find(s=>s.id===id)||songs.find(s=>s.id===id)).filter(Boolean);
    const owned=picked.filter(s=>isOwnedSong(s));
    const ownedIds=owned.map(s=>s.id);
    const skipped=picked.length-ownedIds.length;
    if(!ownedIds.length){
      setNotice(skipped>0?`${skipped} skipped (not yours).`:'No owned songs selected.');
      return;
    }
    const prevFolderById=new Map(owned.map(s=>[s.id,s.folder_id||null]));
    const ownedSet=new Set(ownedIds);
    const prevSongs=songs;
    setSongs(current=>current.map(song=>ownedSet.has(song.id)?{...song,folder_id:folderId||null}:song));
    const res=await runSongUpdateInChunks(ownedIds,{folder_id:folderId||null},'Moving songs');

    if(res.failedIds.length){
      const failSet=new Set(res.failedIds);
      const prevMap=new Map(prevSongs.map(s=>[s.id,s]));
      setSongs(current=>current.map(s=>failSet.has(s.id)?(prevMap.get(s.id)||s):s));
      setSelectedSongIds(new Set(res.failedIds));
    }else{
      exitSelectionMode();
    }

    if(!res.succeededIds.length){
      setNotice(res.errorMessage||'Move failed.');
      return;
    }

    const targetName=folderLabel||(folderId?(folders.find(f=>f.id===folderId)?.name||'folder'):'Unfiled');
    const baseMsg=folderId
      ? `${res.succeededIds.length} moved to "${targetName}"`
      : `${res.succeededIds.length} removed from folder`;
    const suffix=`${skipped>0?` · ${skipped} skipped (not yours)`:''}${res.failedIds.length?` · ${res.failedIds.length} failed`:''}`;
    const movedSnapshot=res.succeededIds.map(id=>({id,prevFolder:prevFolderById.get(id)||null}));

    addToast({
      message:`${baseMsg}${suffix}.`,
      variant:res.failedIds.length?'error':'info',
      ttl:6000,
      undoLabel:'Undo',
      onUndo:async()=>{
        const groups=new Map();
        movedSnapshot.forEach(({id,prevFolder})=>{
          const key=prevFolder||'__NULL__';
          if(!groups.has(key))groups.set(key,[]);
          groups.get(key).push(id);
        });
        for(const [key,groupIds] of groups.entries()){
          const restoreFid=key==='__NULL__'?null:key;
          await runSongUpdateInChunks(groupIds,{folder_id:restoreFid},'Undoing move');
          const gSet=new Set(groupIds);
          setSongs(curr=>curr.map(s=>gSet.has(s.id)?{...s,folder_id:restoreFid}:s));
        }
        setNotice('Move undone.');
      }
    });
  }

  async function bulkMoveSelected(folderId){
    const ids=getSelectedVisibleSongs().map(s=>s.id);
    if(!ids.length)return;
    await bulkMoveIds(ids,folderId);
  }

  async function bulkAddSelectedToPlaylist(playlist,overrideSongs=null){
    const picked=Array.isArray(overrideSongs)?overrideSongs:getSelectedVisibleSongs();
    if(!picked.length)return;
    const personalIds=picked.filter(s=>isOwnedSong(s)).map(s=>s.id);
    const sharedIds=picked.filter(s=>!isOwnedSong(s)).map(s=>s.id);
    const existingP=new Set(Array.isArray(playlist.song_ids)?playlist.song_ids:[]);
    const existingS=new Set(Array.isArray(playlist.shared_song_ids)?playlist.shared_song_ids:[]);
    const addedCount=personalIds.filter(id=>!existingP.has(id)).length+sharedIds.filter(id=>!existingS.has(id)).length;
    const alreadyCount=picked.length-addedCount;
    const nextPersonal=[...new Set([...existingP,...personalIds])];
    const nextShared=[...new Set([...existingS,...sharedIds])];

    const {error}=await supabase.from('playlists').update({
      song_ids:nextPersonal,
      shared_song_ids:nextShared
    }).eq('id',playlist.id);

    if(error){setNotice(error.message);return}
    setPlaylists(current=>current.map(item=>item.id===playlist.id?{...item,song_ids:nextPersonal,shared_song_ids:nextShared}:item));
    setBulkPicker(null);
    if(selectionMode)exitSelectionMode();
    setNotice(addedCount>0?`${addedCount} added to "${playlist.name}"${alreadyCount>0?`, ${alreadyCount} already there`:''}.`:`${alreadyCount} already in "${playlist.name}".`);
  }

  async function bulkRemoveFromActivePlaylist(){
    if(!activePlaylist)return;
    const pickedIds=new Set(getSelectedVisibleSongs().map(s=>s.id));
    if(!pickedIds.size)return;
    const prevPersonal=Array.isArray(activePlaylist.song_ids)?activePlaylist.song_ids:[];
    const prevShared=Array.isArray(activePlaylist.shared_song_ids)?activePlaylist.shared_song_ids:[];
    const nextPersonal=prevPersonal.filter(id=>!pickedIds.has(id));
    const nextShared=prevShared.filter(id=>!pickedIds.has(id));

    const {error}=await supabase.from('playlists').update({
      song_ids:nextPersonal,
      shared_song_ids:nextShared
    }).eq('id',activePlaylist.id);

    if(error){setNotice(error.message);return;}
    setPlaylists(current=>current.map(item=>item.id===activePlaylist.id?{...item,song_ids:nextPersonal,shared_song_ids:nextShared}:item));
    exitSelectionMode();

    addToast({
      message:`Removed ${pickedIds.size} song(s) from "${activePlaylist.name}".`,
      variant:'info',
      ttl:6000,
      undoLabel:'Undo',
      onUndo:async()=>{
        const {error:undoErr}=await supabase.from('playlists').update({song_ids:prevPersonal,shared_song_ids:prevShared}).eq('id',activePlaylist.id);
        if(!undoErr){
          setPlaylists(current=>current.map(item=>item.id===activePlaylist.id?{...item,song_ids:prevPersonal,shared_song_ids:prevShared}:item));
        }
      }
    });
  }

  const activePlaylist=folder.startsWith('playlist:')

    ? playlists.find(p=>p.id===folder.slice(9))

    : null;

  const libraryCtx=useMemo(()=>({
    ownSongs:songs,
    sharedLibrarySongs:sharedSongs,
    publicSongs,
    folders,
    publicFolders,
    publicFolderSongs,
    playlists,
    recentIds,
    sharedFavIds,
    userId:session?.user?.id||null
  }),[songs,sharedSongs,publicSongs,folders,publicFolders,publicFolderSongs,playlists,recentIds,sharedFavIds,session?.user?.id]);

  const libraryCounts=useMemo(()=>getLibraryCounts(libraryCtx),[libraryCtx]);

  const visibleBase=useMemo(()=>getSongsForView({...libraryCtx,folder}),[libraryCtx,folder]);

  const visible=useMemo(()=>{
    const q=search.trim().toLowerCase();
    let result=q
      ? visibleBase.filter(s=>`${s.title||''} ${s.artist||''} ${s.album||''} ${s.filename||''} ${s.owner_display_name||''}`.toLowerCase().includes(q))
      : [...visibleBase];

    if(sort==='az')result.sort((a,b)=>(a.title||'').localeCompare(b.title||''));
    else if(sort==='za')result.sort((a,b)=>(b.title||'').localeCompare(a.title||''));
    else if(sort==='artist')result.sort((a,b)=>(a.artist||'~').localeCompare(b.artist||'~')||(a.title||'').localeCompare(b.title||''));
    else if(sort==='duration')result.sort((a,b)=>(Number(b.duration)||0)-(Number(a.duration)||0));
    else if(sort==='plays')result.sort((a,b)=>(b.play_count||0)-(a.play_count||0));
    else if(sort==='favorites')result.sort((a,b)=>Number(isSongFavouritedByUser(b,sharedFavIds))-Number(isSongFavouritedByUser(a,sharedFavIds))||new Date(b.created_at||0)-new Date(a.created_at||0));
    else if(sort==='recent'){
      result.sort((a,b)=>{
        const ta=a.last_played_at?new Date(a.last_played_at).getTime():0;
        const tb=b.last_played_at?new Date(b.last_played_at).getTime():0;
        if(tb!==ta)return tb-ta;
        const ia=recentIds.indexOf(a.id);
        const ib=recentIds.indexOf(b.id);
        if(ia!==-1||ib!==-1)return (ia===-1?9999:ia)-(ib===-1?9999:ib);
        return new Date(b.created_at||0)-new Date(a.created_at||0);
      });
    }
    else if(sort==='newest')result.sort((a,b)=>new Date(b.created_at||0)-new Date(a.created_at||0));
    return result;
  },[visibleBase,search,sort,sharedFavIds,recentIds]);
  visibleRef.current=visible;

  useEffect(()=>{
    lastSelectedIndexRef.current=null;
  },[search,sort,folder]);

const playlistSongs = useMemo(()=>{
  if(!folder.startsWith('playlist:')) return [];
  return visibleBase;
},[folder,visibleBase]);

  const enrichedSongs=useMemo(()=>Array.isArray(songs)?songs.map(s=>(!s.artwork&&localArtMap?.[s.id])?{...s,artwork:localArtMap[s.id]}:s):[],[songs,localArtMap]);

const heading=folder==='shared'?'Shared Library'

    :folder==='global'?'Global Music'

    :folder==='all'?'All Songs'

    :folder==='favorites'?'Favourites'

    :folder==='unfiled'?'Unfiled Songs'

    :folder==='trash'?'Recently Deleted'

    :folder==='recent'?'Recently Played'

    :folder==='most'?'Most Played'

    : (activePlaylist?.name || folders.find(f=>`folder:${f.id}`===folder)?.name || 'Your Music');

  if(!supabase)return <main className="setup"><div className="brand"><Music2/><h1>Isai Mazhai</h1><p>{'\u0B87\u0B9A\u0BC8 \u0BAE\u0BB4\u0BC8'}</p></div><h2>Connect your Supabase project</h2><p>Create <code>.env.local</code> in the project root and add your project URL and publishable key.</p><pre>VITE_SUPABASE_URL=https://YOUR_PROJECT.supabase.co<br/>VITE_SUPABASE_ANON_KEY=YOUR_PUBLISHABLE_KEY</pre><p>Then restart <code>npm run dev</code>.</p></main>;

  function guestUrl(song){

    return supabase.storage.from('public-music').getPublicUrl(song.storage_path).data.publicUrl;

  }

  function guestPlay(song){

    const a=guestAudioRef.current;

    if(!a)return;

    if(guestPlayId===song.id){

      if(a.paused)a.play().catch(()=>{}); else a.pause();

      return;

    }

    setGuestPlayId(song.id);

    setGuestTime(0);setGuestDur(0);

    a.src=guestUrl(song);

    a.play().catch(()=>{});

  }

  function guestNext(){

    const list=guestFolder

      ? publicSongs.filter(x=>publicFolderSongs.some(l=>l.folder_id===guestFolder&&l.shared_song_id===x.id))

      : publicSongs;

    const i=list.findIndex(x=>x.id===guestPlayId);

    const next=list[i+1];

    if(next)guestPlay(next); else setGuestPlaying(false);

  }

  const guestSongs=guestFolder

    ? publicSongs.filter(x=>publicFolderSongs.some(l=>l.folder_id===guestFolder&&l.shared_song_id===x.id))

    : publicSongs;

  if(!session && guestBrowse) return (

    <main className="auth-page im-guest-page">
      {!motion.isOff&&(
        <div
          className={`im-aurora-backdrop ${guestPlayId?'is-active':'is-idle'}`}
          aria-hidden="true"
          style={{'--aurora-c1':'var(--sec-a)','--aurora-c2':'var(--sec-b)'}}
        >
          <span className="im-mesh-layer"/>
          <span className="im-grain-layer"/>
          <span className="im-aurora-blob im-blob-1"/>
          <span className="im-aurora-blob im-blob-2"/>
          <span className="im-aurora-blob im-blob-3"/>
          <span className="im-aurora-blob im-blob-4"/>
        </div>
      )}
      <LaunchSplash open={splashOpen&&!motion.isOff} onSkip={()=>setSplashOpen(false)}/>

      <section className={'im-guest-card'+(guestPlayId?' has-mini':'')}>

        <header className="im-guest-head">

          <div className="im-guest-brand">

            <BrandLogo size={44} animated={!motion.isOff}/>

            <div><b>ISAI <em>MAZHAI</em></b><small>Global Music Library</small></div>

          </div>

          <button type="button" className="im-guest-back" onClick={()=>{const a=guestAudioRef.current;if(a)a.pause();setGuestPlayId('');setGuestBrowse(false)}}>Back to login</button>

        </header>

        <div className="im-guest-title">

          <p className="auth-eyebrow">OPEN TO EVERYONE</p>

          <h1>Global Music</h1>

          <p className="im-guest-sub">Browse and listen to music shared publicly by the Isai Mazhai community.</p>

        </div>

        {publicFolders.length>0&&(

          <div className="im-guest-chips">

            <button type="button" className={'im-gchip'+(!guestFolder?' is-on':'')} onClick={()=>setGuestFolder('')}>All <span>{publicSongs.length}</span></button>

            {publicFolders.map(f=>(

              <button type="button" key={f.id} className={'im-gchip'+(guestFolder===f.id?' is-on':'')} onClick={()=>setGuestFolder(f.id)}>

                {f.name} <span>{publicFolderSongs.filter(l=>l.folder_id===f.id).length}</span>

              </button>

            ))}

          </div>

        )}

        <div className="im-guest-list">

          {guestSongs.map(song=>{

            const on=guestPlayId===song.id;
            const cleaned=cleanTrackTitle(song.title||song.filename,song.artist||'',song.album||'');

            return (

              <div className={'im-grow'+(on?' is-on':'')} key={song.id}>

                <button type="button" className="im-gplay" aria-label={on&&guestPlaying?'Pause':'Play'} onClick={()=>guestPlay(song)}>

                  {on&&guestPlaying?<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><rect x="6" y="5" width="4" height="14" rx="1" fill="currentColor"/><rect x="14" y="5" width="4" height="14" rx="1" fill="currentColor"/></svg>:<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M8 5v14l11-7z" fill="currentColor"/></svg>}

                </button>

                <TrackArtwork track={{...song,title:cleaned.title,artist:cleaned.artist}} size={38}/>

                <div className="im-ginfo">

                  <b title={song.title||song.filename}>{cleaned.title}</b>

                  {(cleaned.artist||cleaned.album)&&(
                    <small>{[cleaned.artist,cleaned.album].filter(Boolean).join(' \u00b7 ')}</small>
                  )}

                </div>

              </div>

            );

          })}

          {!guestSongs.length&&(

            <div className="im-gempty"><Music2 size={34}/><h3>No songs here yet</h3><p>Publicly shared songs will appear here.</p></div>

          )}

        </div>

        <div className="im-guest-foot">

          <p>Sign in to upload your own music and publish songs.</p>

          <button type="button" className="google-login" onClick={googleSignIn} disabled={busy}>Continue with Google</button>

        </div>

        <audio ref={guestAudioRef} preload="none"

          onTimeUpdate={e=>setGuestTime(e.currentTarget.currentTime)}

          onLoadedMetadata={e=>setGuestDur(e.currentTarget.duration||0)}

          onPlay={()=>setGuestPlaying(true)} onPause={()=>setGuestPlaying(false)}

          onEnded={guestNext}/>

      </section>

      {guestPlayId&&(()=>{

        const cur=publicSongs.find(x=>x.id===guestPlayId);

        return (

          <div className="im-guest-mini">

            <button type="button" className="im-gplay" aria-label="Play or pause" onClick={()=>cur&&guestPlay(cur)}>

              {guestPlaying?<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><rect x="6" y="5" width="4" height="14" rx="1" fill="currentColor"/><rect x="14" y="5" width="4" height="14" rx="1" fill="currentColor"/></svg>:<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M8 5v14l11-7z" fill="currentColor"/></svg>}

            </button>

            <div className="im-gmini-mid">

              <b>{cur?(cur.title||cur.filename):''}</b>

              <div className="im-gmini-bar">

                <span>{formatTime(guestTime)}</span>

                <input type="range" min="0" max={guestDur||0} step="0.1" value={Math.min(guestTime,guestDur||0)}

                  onChange={e=>{const t=Number(e.target.value);setGuestTime(t);if(guestAudioRef.current)guestAudioRef.current.currentTime=t;}}/>

                <span>{formatTime(guestDur)}</span>

              </div>

            </div>

          </div>

        );

      })()}

    </main>

  );

  if(!session)return (

    <main className="auth-page">
      <LaunchSplash open={splashOpen&&!motion.isOff} onSkip={()=>setSplashOpen(false)}/>

      <div className="auth-glow glow-one"></div><div className="auth-glow glow-two"></div>

      <div className="rain-decoration rain-one">{'\u266B'}</div><div className="rain-decoration rain-two">{'\u266A'}</div>

      <section className="auth-card">

        <div className="auth-logo"><BrandLogo size={54} animated={!motion.isOff}/><div><span>ISAI</span> <b>MAZHAI</b><small>YOUR PERSONAL MUSIC CLOUD</small></div></div>

        <div className="auth-art"><div className="art-circle circle-one"></div><div className="art-circle circle-two"></div><div className="art-note">{'\u266B'}</div><div className="art-wave"></div><div className="art-wave wave-two"></div></div>

        <p className="auth-eyebrow">WELCOME TO YOUR MUSIC WORLD</p>

        <h1>Every song.<br/><span>Every emotion.</span></h1>

        <p className="auth-description">Your music, your memories, your space. Listen to your favourite songs wherever life takes you.</p>

        <button type="button" className="google-login" disabled={busy} onClick={googleSignIn}>

          <svg viewBox="0 0 48 48" width="22" height="22" aria-hidden="true">

            <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/>

            <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.73 7.18l7.63 5.92c4.45-4.12 7.14-10.18 7.14-17.57z"/>

            <path fill="#FBBC05" d="M10.53 28.59A14.4 14.4 0 0 1 9.75 24c0-1.59.27-3.13.76-4.59l-7.98-6.19A23.9 23.9 0 0 0 0 24c0 3.88.93 7.56 2.56 10.78l7.97-6.19z"/>

            <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.9-5.88l-7.63-5.92c-2.12 1.42-4.83 2.27-8.27 2.27-6.26 0-11.57-4.22-13.46-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/>

          </svg>

          <span>{busy?'Connecting...':'Continue with Google'}</span>

        </button>

        <button type="button" className="im-guest-btn" onClick={()=>setGuestBrowse(true)}>Browse Global Music without login</button>

        {notice&&<p className="notice">{notice}</p>}

        <div className="auth-divider"><span>SECURE SIGN IN</span></div>

        <p className="auth-bottom">Your personal collection, safely stored in the cloud.</p>

      </section>

      <footer className="auth-footer">{'\u0B87\u0B9A\u0BC8 \u0BAE\u0BB4\u0BC8'} &middot; MADE FOR THE LOVE OF MUSIC</footer>

    </main>

  );

  function getPlaylistTracks(p){
    if(!p)return [];
    const pIds=Array.isArray(p.song_ids)?p.song_ids:[];
    const sIds=Array.isArray(p.shared_song_ids)?p.shared_song_ids:[];
    const personal=pIds.map(id=>songs.find(x=>!x.deleted_at&&x.id===id)).filter(Boolean).map(x=>({...x,source:'personal'}));
    const shared=sIds.map(id=>publicSongs.find(x=>x.id===id)).filter(Boolean).map(x=>({...x,_isPublic:true,source:'global'}));
    return [...personal,...shared];
  }

  function playPlaylist(p){
    const tracks=getPlaylistTracks(p);
    if(!tracks.length){
      setNotice('This playlist has no songs yet.');
      return;
    }
    const [first,...rest]=tracks;
    if(rest.length){
      preloadedRef.current=null;
      setSmartQueue(rest.map(normalizeQueueItem).filter(Boolean));
    }
    playSong(first);
  }

  function queuePlaylist(p){
    const tracks=getPlaylistTracks(p);
    if(!tracks.length){
      setNotice('This playlist has no songs yet.');
      return;
    }
    tracks.forEach(t=>addToQueue(t));
    addToast({message:`Added ${tracks.length} song(s) from "${p.name}" to queue.`,variant:'success'});
  }

  async function downloadSongFile(song){
    if(!song)return;
    const src=getTrackSource(song);
    if(src==='youtube'){
      setNotice('YouTube tracks play via the official player and cannot be downloaded.');
      return;
    }
    if(src==='audius'){
      setNotice('Use the Save button in Online Music for artist-authorized Audius downloads.');
      return;
    }
    try{
      setBackupBusy(true);
      const fileUrl=await getSongPlaybackUrl(song);
      const response=await fetch(fileUrl);
      if(!response.ok)throw new Error('Download failed.');
      const blob=await response.blob();
      const objectUrl=URL.createObjectURL(blob);
      const link=document.createElement('a');
      link.href=objectUrl;
      link.download=song.filename||song.title||'isai-mazhai-song';
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(()=>URL.revokeObjectURL(objectUrl),1000);
      setNotice('Song download started.');
    }catch(error){
      setNotice('Download failed: '+(error?.message||error));
    }finally{
      setBackupBusy(false);
    }
  }

  shortcutActionsRef.current={
    session,
    current,
    duration,
    contextMenu,
    commandOpen,
    avatarMenuOpen,
    dialog,
    addSongsOpen,
    settingsOpen,
    nowPlayingOpen,
    onlineMusicOpen,
    jamOpen,
    queueOpen,
    mobileNavOpen,
    bulkPicker,
    bulkMoreOpen,
    selectionMode,
    selectedSongIds,
    togglePlayPause,
    seekUnified,
    playStep,
    toggleFav,
    navigatePage
  };

  return (
    <div
      className={`app ${current?'has-mini-player':''}`}
      onDragEnter={e=>{
        if(e.dataTransfer?.types?.includes('Files')){
          e.preventDefault();
          dragDepthRef.current++;
          setDragFileActive(true);
        }
      }}
      onDragOver={e=>{
        if(e.dataTransfer?.types?.includes('Files')){
          e.preventDefault();
        }
      }}
      onDragLeave={e=>{
        if(e.dataTransfer?.types?.includes('Files')){
          dragDepthRef.current=Math.max(0,dragDepthRef.current-1);
          if(dragDepthRef.current===0)setDragFileActive(false);
        }
      }}
      onDrop={e=>{
        if(!e.dataTransfer?.types?.includes('Files'))return;
        e.preventDefault();
        dragDepthRef.current=0;
        setDragFileActive(false);
        const dropped=Array.from(e.dataTransfer.files||[]);
        if(!dropped.length)return;
        const zip=dropped.find(f=>extOf(f.name)==='zip');
        const audioDropped=dropped.filter(f=>audioTypes.has(extOf(f.name)));
        const targetFld=currentFolderId()||uploadFolderId||null;
        if(audioDropped.length)uploadFiles(audioDropped,targetFld);
        else if(zip)importZip(zip);
        else setNotice('Drop audio files (.mp3, .m4a, .flac, .wav, .ogg) or a .zip archive.');
      }}
    >
      {!motion.isOff&&(
        <div
          className={`im-aurora-backdrop ${playing?'is-active':'is-idle'}`}
          aria-hidden="true"
          style={current?.artwork&&prefs.dynamicBgEnabled&&artPalette?{
            '--aurora-c1':artPalette[0],
            '--aurora-c2':artPalette[1]
          }:{
            '--aurora-c1':'var(--sec-a)',
            '--aurora-c2':'var(--sec-b)'
          }}
        >
          <span className="im-mesh-layer"/>
          <span className="im-grain-layer"/>
          <span className="im-aurora-blob im-blob-1"/>
          <span className="im-aurora-blob im-blob-2"/>
          <span className="im-aurora-blob im-blob-3"/>
          <span className="im-aurora-blob im-blob-4"/>
        </div>
      )}
      <LaunchSplash open={splashOpen&&!motion.isOff} onSkip={()=>setSplashOpen(false)}/>
      {idleScreensaver&&current&&playing&&!motion.isOff&&(
        <div className="im-screensaver-overlay" onClick={()=>setIdleScreensaver(false)} role="presentation">
          <div className="im-screensaver-card">
            <div className="im-screensaver-art">
              <span className="im-np-halo is-playing" aria-hidden="true"/>
              <TrackArtwork track={current} size={230}/>
            </div>
            <b>{cleanTrackTitle(current.title||current.filename,current.artist||'').title}</b>
            <small>{cleanTrackTitle(current.title||current.filename,current.artist||'').artist||'Isai Mazhai'}</small>
            <div className="im-np-deco-bars is-playing" aria-hidden="true">
              {Array.from({length:16},(_,idx)=><span key={idx} style={{'--idx':idx}}/>)}
            </div>
            <span className="im-screensaver-hint">Move pointer or press any key to wake</span>
          </div>
        </div>
      )}
      {dragFileActive&&(
        <div className="im-dropzone-overlay im-glass" aria-hidden="true">
          <div className="im-dropzone-card">
            <span className="im-dropzone-ripple" aria-hidden="true"/>
            <CloudUpload size={42}/>
            <h3>Drop music files anywhere</h3>
            <p>Audio files &amp; .zip archives are automatically tagged with ID3 metadata and cover art.</p>
          </div>
        </div>
      )}

      {dupPrompt&&(
        <div className="modal-backdrop im-modal-backdrop" role="dialog" aria-modal="true" aria-label="Duplicate song detected">
          <div className="app-modal im-glass im-dup-modal">
            <h3>Duplicate track detected</h3>
            <p className="im-modal-sub"><b>{dupPrompt.filename}</b> matches an existing song in your library.</p>
            <div className="modal-buttons">
              <button type="button" onClick={()=>{const r=dupPrompt.resolve;setDupPrompt(null);r('skip-all');}}>Skip all duplicates</button>
              <button type="button" onClick={()=>{const r=dupPrompt.resolve;setDupPrompt(null);r('skip');}}>Skip</button>
              <button type="button" className="primary" onClick={()=>{const r=dupPrompt.resolve;setDupPrompt(null);r('keep');}}>Keep both</button>
            </div>
          </div>
        </div>
      )}

      {uploadQueue.length>0&&(
        <aside className="im-upload-queue im-glass" aria-label="Upload progress">
          <div className="im-upload-q-head">
            <b>Imports ({uploadQueue.filter(u=>u.status==='done').length}/{uploadQueue.length})</b>
            <button type="button" onClick={()=>setUploadQueue([])} aria-label="Dismiss upload list"><X size={14}/></button>
          </div>
          <div className="im-upload-q-list">
            {uploadQueue.map(u=>{
              const r=12;
              const circ=2*Math.PI*r;
              const dashOffset=circ*(1-(u.progress||0)/100);
              return (
                <div key={u.key} className={`im-upload-q-row is-${u.status}`}>
                  <svg className="im-progress-ring" width="30" height="30" viewBox="0 0 30 30" aria-hidden="true">
                    <circle cx="15" cy="15" r={r} fill="none" stroke="rgba(255,255,255,0.14)" strokeWidth="3"/>
                    <circle cx="15" cy="15" r={r} fill="none" stroke="currentColor" strokeWidth="3"
                      strokeDasharray={circ} strokeDashoffset={dashOffset} strokeLinecap="round"
                      transform="rotate(-90 15 15)"/>
                  </svg>
                  <div className="im-upload-q-meta">
                    <b title={u.name}>{u.name}</b>
                    <small>{u.error||u.status}</small>
                  </div>
                </div>
              );
            })}
          </div>
        </aside>
      )}
      <Suspense fallback={null}>
        {jamOpen&&<JamRooms supabase={supabase} session={session} songs={publicSongs} audio={audio} current={current} playing={playing} onPlaySong={playSong} onClose={()=>setJamOpen(false)}/>}
        {onlineMusicOpen&&<OnlineMusic
          open={onlineMusicOpen}
          supabase={supabase}
          librarySongs={songs}
          currentTrack={current}
          isPlaying={playing}
          smartQueue={smartQueue}
          onClose={()=>setOnlineMusicOpen(false)}
          onPlayTrack={track=>playSong(track)}
          onPauseTrack={togglePlayPause}
          onPlayNext={track=>playNextInQueue(track)}
          onAddToQueue={track=>addToQueue(track)}
          onSongSaved={async(savedRow,blob)=>{
            if(savedRow){
              setSongs(prev=>prev.some(s=>s.id===savedRow.id)?prev:[savedRow,...prev]);
              if(blob){
                const cached=await cacheOfflineAudio(savedRow.id,blob);
                if(cached)setOfflineIds(ids=>ids.includes(savedRow.id)?ids:[...ids,savedRow.id]);
              }
            }
            await loadLibrary();
          }}
        />}
      </Suspense>

      {youtubeTrack&&(
        <div className={`im-youtube-player ${youtubeDisplayMode==='audio'?'is-audio':'is-video'} ${onlineMusicOpen?'is-open':'is-mini'} ${current?'has-player-bar':''}`}>
          <div className="im-youtube-player-heading">
            <div className="im-youtube-mode-toggle">
              <button type="button" onClick={()=>setYoutubeDisplayMode('audio')} aria-pressed={youtubeDisplayMode==='audio'}>Audio Mode</button>
              <button type="button" onClick={()=>setYoutubeDisplayMode('video')} aria-pressed={youtubeDisplayMode==='video'}>Video Mode</button>
            </div>
            <span title={youtubeTrack.title||'YouTube playback'}>{youtubeTrack.title||'YouTube playback'}</span>
            <button type="button" className="im-yt-close" onClick={()=>stopYouTube(current?.source==='youtube')} aria-label="Stop YouTube playback">&times;</button>
          </div>
          <div className="im-yt-frame-wrap" ref={ytMountRef}/>
          {!onlineMusicOpen&&(
            <div className="im-yt-mini-actions">
              <span className="im-source-pill is-youtube">{youtubeTrack.isPlaylist?'YouTube Playlist':'YouTube'}</span>
              <button className="im-youtube-reopen" type="button" onClick={()=>setOnlineMusicOpen(true)}>Open Online Music</button>
            </div>
          )}
        </div>
      )}

      {spotifyTrack&&(
        <div className={`im-spotify-player im-glass ${current?'has-player-bar':''}`}>
          <div className="im-youtube-player-heading">
            <span className="im-source-pill is-spotify">Spotify Official Embed</span>
            <span title={spotifyTrack.title}>{spotifyTrack.title}</span>
            <button type="button" className="im-yt-close" onClick={()=>stopSpotify(current?.source==='spotify')} aria-label="Close Spotify embed">&times;</button>
          </div>
          <iframe
            title={`Spotify player: ${spotifyTrack.title}`}
            src={spotifyTrack.embedUrl || `https://open.spotify.com/embed/${spotifyTrack.spotifyKind||'track'}/${spotifyTrack.spotifyId}?utm_source=generator&theme=0`}
            width="100%"
            height="152"
            frameBorder="0"
            allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture"
            loading="lazy"
          />
          <div className="im-spotify-foot">
            <small>Full playback follows your browser Spotify login &amp; Premium status; otherwise plays a 30s preview.</small>
            {spotifyTrack.externalUrl&&(
              <a href={spotifyTrack.externalUrl} target="_blank" rel="noopener noreferrer">Open in Spotify</a>
            )}
          </div>
        </div>
      )}

      <audio crossOrigin="anonymous" preload="auto" className="player-audio"
        ref={el=>{
          audioA.current=el;
          if(el && activeDeckRef.current===0)audio.current=el;
        }}
        onPlayCapture={()=>audioContextRef.current?.resume().catch(()=>{})}
        onPlay={()=>{if(audioA.current===audio.current)setPlaying(true)}}
        onPause={()=>{if(audioA.current===audio.current)setPlaying(false)}}
        onEnded={()=>{if(audioA.current===audio.current)handleSongEnded()}}
        onError={()=>{
          if(audioA.current===audio.current && currentRef.current && getTrackSource(currentRef.current)!=='youtube'){
            setPlaying(false);
            setNotice('Playback interrupted or stream unavailable. Try again or skip to next.');
          }
        }}
        onLoadedMetadata={e=>{
          if(e.currentTarget===audio.current){
            const d=e.currentTarget.duration||0;
            setDuration(d);
            if(currentRef.current?.id&&d>0)recordSongDuration(currentRef.current.id,d);
          }
        }}
        onDurationChange={e=>{
          if(e.currentTarget===audio.current)setDuration(e.currentTarget.duration||0);
        }}
        onTimeUpdate={handleAudioProgress}/>
      <audio crossOrigin="anonymous" preload="auto" className="player-audio"
        ref={el=>{
          audioB.current=el;
          if(el && activeDeckRef.current===1)audio.current=el;
        }}
        onPlayCapture={()=>audioContextRef.current?.resume().catch(()=>{})}
        onPlay={()=>{if(audioB.current===audio.current)setPlaying(true)}}
        onPause={()=>{if(audioB.current===audio.current)setPlaying(false)}}
        onEnded={()=>{if(audioB.current===audio.current)handleSongEnded()}}
        onError={()=>{
          if(audioB.current===audio.current && currentRef.current && getTrackSource(currentRef.current)!=='youtube'){
            setPlaying(false);
            setNotice('Playback interrupted or stream unavailable. Try again or skip to next.');
          }
        }}
        onLoadedMetadata={e=>{
          if(e.currentTarget===audio.current){
            const d=e.currentTarget.duration||0;
            setDuration(d);
            if(currentRef.current?.id&&d>0)recordSongDuration(currentRef.current.id,d);
          }
        }}
        onDurationChange={e=>{
          if(e.currentTarget===audio.current)setDuration(e.currentTarget.duration||0);
        }}
        onTimeUpdate={handleAudioProgress}/>

      <header className="im-glass">
        <div className="im-header-left">
          <button
            type="button"
            className="iconbtn im-mobile-menu-slot"
            aria-label={mobileNavOpen?'Close navigation menu':'Open navigation menu'}
            aria-expanded={mobileNavOpen}
            aria-controls="im-mobile-sidebar"
            onClick={()=>setMobileNavOpen(v=>!v)}
          >
            <span/><span/><span/>
          </button>
          <button
            type="button"
            className="iconbtn im-sidebar-toggle"
            onClick={()=>updatePref('sidebarCollapsed',!prefs.sidebarCollapsed)}
            title={prefs.sidebarCollapsed?'Expand sidebar':'Collapse sidebar'}
            aria-label={prefs.sidebarCollapsed?'Expand sidebar':'Collapse sidebar'}
          >
            {prefs.sidebarCollapsed?<PanelLeftOpen size={18}/>:<PanelLeftClose size={18}/>}
          </button>
          <div className="brand small im-header-brand">
            <BrandLogo size={36} playing={playing&&!motion.isOff} animated={!motion.isOff}/>
            <div><b>Isai Mazhai</b><small>{'\u0B87\u0B9A\u0BC8 \u0BAE\u0BB4\u0BC8'}</small></div>
            {playing&&!motion.isOff&&<EqualizerBars playing size="sm" className="im-logo-eq"/>}
          </div>
          <span className="im-header-page-title">
            {onlineMusicOpen?'Online Music':jamOpen?'Jam Rooms':activePage==='home'?'Home':activePage==='search'?'Global Search':activePage==='stats'?'Listening Stats':activePage==='profile'?'Profile & Settings':heading}
          </span>
        </div>
        <div className="im-header-actions">
          <button type="button" className="im-header-pill" onClick={()=>setCommandOpen(true)} title="Command Palette (Ctrl+K)">
            <Search size={15}/> <span>Search or jump...</span> <kbd>Ctrl+K</kbd>
          </button>
          <button
            type="button"
            className={`iconbtn im-queue-header-btn ${queueOpen?'is-active':''}`}
            data-im-queue-target="main"
            onClick={()=>setQueueOpen(v=>!v)}
            title="Up Next Queue (Q)"
            aria-label="Toggle Up Next Queue"
          >
            <ListMusic size={18}/>
            {smartQueue.length>0&&<span key={smartQueue.length} className="im-queue-tick">{smartQueue.length}</span>}
          </button>
          <button type="button" className="iconbtn im-header-shortcut-btn" onClick={()=>setDialog({type:'shortcuts'})} title="Keyboard Shortcuts (?)" aria-label="Keyboard Shortcuts">
            <Keyboard size={18}/>
          </button>
          <div className="im-avatar-wrap" onClick={e=>e.stopPropagation()}>
            {(()=>{
              const displayName=formatDisplayName(session.user);
              return (
                <>
                  <button
                    type="button"
                    className={`im-avatar-btn ${avatarMenuOpen?'is-open':''}`}
                    onClick={()=>setAvatarMenuOpen(v=>!v)}
                    aria-expanded={avatarMenuOpen}
                    aria-haspopup="menu"
                    title={session.user.email||'Account menu'}
                  >
                    <span className="im-avatar-circle">
                      {(displayName||'I').trim().slice(0,2).toUpperCase()}
                    </span>
                    <span className="im-avatar-name" title={displayName}>
                      {displayName}
                    </span>
                    <ChevronDown size={14}/>
                  </button>
                  {avatarMenuOpen&&(
                    <div className="im-avatar-menu im-glass" role="menu">
                      <div className="im-avatar-head">
                        <b>{displayName||'Personal Cloud'}</b>
                        <small>{session.user.email}</small>
                      </div>
                      <button type="button" role="menuitem" onClick={()=>{setAvatarMenuOpen(false);navigatePage('profile')}}><User size={15}/> Profile &amp; Appearance</button>
                      <button type="button" role="menuitem" onClick={()=>{setAvatarMenuOpen(false);navigatePage('stats')}}><BarChart3 size={15}/> Listening Stats</button>
                      <button type="button" role="menuitem" onClick={()=>{setAvatarMenuOpen(false);setSettingsOpen(true)}}><SlidersHorizontal size={15}/> Player Settings &amp; EQ</button>
                      <button type="button" role="menuitem" onClick={()=>{setAvatarMenuOpen(false);setDialog({type:'diary'})}}><FileEdit size={15}/> Music Diary</button>
                      <div className="im-menu-sep"/>
                      <button type="button" role="menuitem" onClick={()=>{setAvatarMenuOpen(false);exportLibraryBackup()}} disabled={backupBusy}><Download size={15}/> Export Library Backup</button>
                      <button type="button" role="menuitem" onClick={()=>{setAvatarMenuOpen(false);document.getElementById('im-backup-file')?.click()}} disabled={backupBusy}><Upload size={15}/> Restore Backup</button>
                      {installPrompt&&<button type="button" role="menuitem" onClick={()=>{setAvatarMenuOpen(false);handleInstallApp()}}><Download size={15}/> Install App</button>}
                      <button type="button" role="menuitem" onClick={()=>{setAvatarMenuOpen(false);setDialog({type:'shortcuts'})}}><Keyboard size={15}/> Keyboard Shortcuts</button>
                      <div className="im-menu-sep"/>
                      <button type="button" role="menuitem" className="is-danger" onClick={()=>{setAvatarMenuOpen(false);signOut()}}><LogOut size={15}/> Sign Out</button>
                    </div>
                  )}
                </>
              );
            })()}
          </div>
        </div>
      </header>

      {(()=>{
        const sidebarNode=(
          <aside
            id="im-mobile-sidebar"
            ref={sidebarRef}
            className={`sidebar ${isMobileDrawerViewport?'is-mobile-drawer':'im-glass'} ${mobileNavOpen?'is-mobile-open':''}`}
            role={isMobileDrawerViewport&&mobileNavOpen?'dialog':undefined}
            aria-modal={isMobileDrawerViewport&&mobileNavOpen?true:undefined}
            aria-label="Navigation menu"
          >
            {!isMobileDrawerViewport&&<span className="im-sidebar-active-pill" aria-hidden="true"/>}
            <div className="sidebar-brand">
              <div className="brand small">
                <BrandLogo size={34} animated={!motion.isOff}/>
                <div><b>Isai Mazhai</b><small>{'\u0B87\u0B9A\u0BC8 \u0BAE\u0BB4\u0BC8'}</small></div>
              </div>
              <button type="button" className="iconbtn im-drawer-close" onClick={()=>setMobileNavOpen(false)} aria-label="Close navigation menu">
                <X size={18}/>
              </button>
            </div>
            <button type="button" className={`im-nav-item ${!onlineMusicOpen&&!jamOpen&&activePage==='home'?'selected':''}`} onClick={()=>navigatePage('home')} title="Home"><Home size={18}/> <span>Home</span></button>
            <button type="button" className={`im-nav-item ${!onlineMusicOpen&&!jamOpen&&activePage==='search'?'selected':''}`} onClick={()=>navigatePage('search')} title="Search"><Search size={18}/> <span>Search</span></button>
            <button type="button" className={`im-nav-item ${onlineMusicOpen?'selected':''}`} onClick={()=>{closeMobileDrawer();setJamOpen(false);setOnlineMusicOpen(true)}} title="Online Music">
              <Cloud size={18}/> <span>Online Music</span>
              {playing&&!motion.isOff&&current&&!['personal','global'].includes(getTrackSource(current))&&<EqualizerBars playing size="sm" className="im-side-eq"/>}
            </button>
            <button type="button" className={`im-nav-item ${!onlineMusicOpen&&!jamOpen&&activePage==='library'&&folder==='all'?'selected':''}`} onClick={()=>navigateLibraryFolder('all')} title="Your Library">
              <Music2 size={18}/> <span>Your Library</span>
              {playing&&!motion.isOff&&current&&['personal','global'].includes(getTrackSource(current))&&<EqualizerBars playing size="sm" className="im-side-eq"/>}
              <em className="im-nav-count">{libraryCounts.all}</em>
            </button>
            <button type="button" className={`im-nav-item ${!onlineMusicOpen&&!jamOpen&&activePage==='library'&&folder==='shared'?'selected':''}`} onClick={()=>navigateLibraryFolder('shared')} title="Shared Library">
              <Users size={18}/> <span>Shared Library</span>
              <em className="im-nav-count">{libraryCounts.shared}</em>
            </button>
            <button type="button" className={`im-nav-item ${!onlineMusicOpen&&!jamOpen&&activePage==='library'&&folder==='favorites'?'selected':''}`} onClick={()=>navigateLibraryFolder('favorites')} title="Liked Songs">
              <Heart size={18}/> <span>Liked Songs</span>
              {playing&&!motion.isOff&&current&&isSongFavouritedByUser(current,sharedFavIds)&&<EqualizerBars playing size="sm" className="im-side-eq"/>}
              {libraryCounts.favorites>0&&<em className="im-nav-count">{libraryCounts.favorites}</em>}
            </button>
            <button type="button" className={`im-nav-item ${!onlineMusicOpen&&!jamOpen&&activePage==='library'&&folder==='recent'?'selected':''}`} onClick={()=>navigateLibraryFolder('recent')} title="Recently Played"><Clock size={18}/> <span>Recently Played</span></button>
            <button type="button" className={`im-nav-item ${!onlineMusicOpen&&!jamOpen&&activePage==='library'&&folder==='most'?'selected':''}`} onClick={()=>navigateLibraryFolder('most')} title="Most Played"><ArrowUpDown size={18}/> <span>Most Played</span></button>
            <button type="button" className={`im-nav-item ${!onlineMusicOpen&&!jamOpen&&activePage==='stats'?'selected':''}`} onClick={()=>navigatePage('stats')} title="Listening Stats"><BarChart3 size={18}/> <span>Listening Stats</span></button>
            <button type="button" className="im-nav-item im-add-songs-nav" onClick={()=>{closeMobileDrawer();setAddSongsOpen(true)}} title="Add Songs"><Upload size={18}/> <span>Add Songs</span></button>

            <div className="sidehead">
              <button type="button" className="im-side-collapse" onClick={()=>setFoldersOpen(v=>!v)} aria-expanded={foldersOpen}>
                {foldersOpen?<ChevronDown size={13}/>:<ChevronRight size={13}/>}
                <span>Folders ({folders.length})</span>
              </button>
              <button type="button" onClick={()=>{closeMobileDrawer();addFolder()}} title="Create folder" aria-label="Create folder"><Plus size={15}/></button>
            </div>

            {foldersOpen&&folders.map((f,idx)=>{
              const count=libraryCounts.byFolder?.[f.id]??0;
              return <div key={f.id} className="im-folder-row im-fan-row" style={{'--fan-i':Math.min(idx,10)}} onContextMenu={e=>openContextMenu(e,'folder',f)}>
                <button
                  type="button"
                  title={f.name}
                  className={`im-folder-open im-side-row-btn ${!onlineMusicOpen&&!jamOpen&&activePage==='library'&&folder===`folder:${f.id}`?'selected':''}`}
                  onClick={()=>navigateLibraryFolder(`folder:${f.id}`)}
                >
                  <span className="im-side-ico"><FolderOpen size={18}/></span>
                  <span className="im-folder-label">{f.name}</span>
                  <span className="folder-song-count im-side-count">{count}</span>
                </button>
                <span className="im-side-row-actions">
                  <button type="button" className="iconbtn im-folder-rename" title={`Folder options for ${f.name}`} aria-label={`Folder options for ${f.name}`} onClick={e=>{e.stopPropagation();closeMobileDrawer();openContextMenu(e,'folder',f);}}>
                    <MoreHorizontal size={15}/>
                  </button>
                </span>
              </div>;
            })}

            <div className="sidehead">
              <button type="button" className="im-side-collapse" onClick={()=>setPlaylistsOpen(v=>!v)} aria-expanded={playlistsOpen}>
                {playlistsOpen?<ChevronDown size={13}/>:<ChevronRight size={13}/>}
                <span>Playlists ({playlists.length})</span>
              </button>
            </div>

            {playlistsOpen&&playlists.map((p,idx)=>(
              <div className={`playlist-row im-folder-row im-fan-row ${!onlineMusicOpen&&!jamOpen&&activePage==='library'&&folder===`playlist:${p.id}`?'selected':''}`} key={p.id} style={{'--fan-i':Math.min(idx,10)}} onContextMenu={e=>openContextMenu(e,'playlist',p)}>
                <button type="button" className="playlist-name im-side-row-btn" title={p.name} onClick={()=>navigateLibraryFolder(`playlist:${p.id}`)}>
                  <span className="im-side-ico"><ListMusic size={18}/></span>
                  <span className="im-folder-label">{p.name}</span>
                  <span className="playlist-song-count im-side-count">{libraryCounts.byPlaylist?.[p.id]??0}</span>
                </button>
                <span className="im-side-row-actions">
                  <button type="button" className="iconbtn playlist-menu im-folder-rename" title={`Options for ${p.name}`} aria-label={`Options for playlist ${p.name}`} onClick={e=>{closeMobileDrawer();openContextMenu(e,'playlist',p)}}><MoreHorizontal size={15}/></button>
                </span>
              </div>
            ))}

            <div className="newplaylist"><input placeholder="New playlist" value={playlistName} onChange={e=>setPlaylistName(e.target.value)} onKeyDown={e=>{if(e.key==='Enter'){closeMobileDrawer();addPlaylist()}}}/><button type="button" onClick={()=>{closeMobileDrawer();addPlaylist()}} title="Create playlist" aria-label="Create playlist"><Plus size={16}/></button></div>

            <div className="sidehead"><span>Library</span></div>

            <button type="button" className={`im-nav-item ${!onlineMusicOpen&&!jamOpen&&activePage==='library'&&folder==='trash'?'selected':''}`} onClick={()=>navigateLibraryFolder('trash')} title="Recently Deleted"><Trash2 size={18}/> <span>Recently Deleted</span> <em className="im-nav-count">{libraryCounts.trash}</em></button>
            <button type="button" className={`im-nav-item ${!onlineMusicOpen&&jamOpen?'selected':''}`} onClick={()=>{closeMobileDrawer();setOnlineMusicOpen(false);setJamOpen(true)}} title="Jam Rooms"><Radio size={18}/> <span>Jam Rooms</span></button>
            <button type="button" className={`im-nav-item ${!onlineMusicOpen&&!jamOpen&&activePage==='profile'?'selected':''}`} onClick={()=>navigatePage('profile')} title="Profile & Appearance"><User size={18}/> <span>Profile &amp; Appearance</span></button>
            <button type="button" className="im-nav-item" onClick={()=>{closeMobileDrawer();setSettingsOpen(true)}} title="Settings"><SlidersHorizontal size={18}/> <span>Settings</span></button>

          </aside>
        );
        return (
          <div className={`layout ${prefs.sidebarCollapsed?'is-sidebar-collapsed':''}`}>
            {isMobileDrawerViewport&&typeof document!=='undefined'&&document.body&&createPortal(
              <>
                {mobileNavOpen&&<div className="im-drawer-backdrop" onClick={()=>setMobileNavOpen(false)} aria-hidden="true"/>}
                {sidebarNode}
              </>,
              document.body
            )}
            {!isMobileDrawerViewport&&sidebarNode}
            <section className="content">

          {reducedReason&&!reducedBannerDismissed&&!prefs.motionOverride&&(
            <div className="im-motion-banner" role="status">
              <span>Animations are reduced ({reducedReason==='system'?'system setting':'low-power'}).</span>
              <div className="im-motion-banner-actions">
                <button type="button" className="im-motion-enable-btn" onClick={enableAnimationsAnyway}>Enable animations anyway</button>
                <button type="button" className="im-motion-dismiss-btn" onClick={()=>setReducedBannerDismissed(true)} aria-label="Dismiss banner"><X size={14}/></button>
              </div>
            </div>
          )}

          {notice&&<div className="notice im-inline-notice">{notice}<button onClick={()=>setNoticeRaw('')} aria-label="Dismiss"><X size={14}/></button></div>}

          {activePage==='home'&&(
            <LazyErrorBoundary>
              <Suspense fallback={<SkeletonRows count={5}/>}>
                <HomeDashboard
                  session={session}
                  songs={enrichedSongs}
                  publicSongs={publicSongs}
                  folders={folders}
                  publicFolderSongs={publicFolderSongs}
                  playlists={playlists}
                  libraryCounts={libraryCounts}
                  historyItems={historyItems}
                  recentIds={recentIds}
                  current={current}
                  playing={playing}
                  libraryBusy={busy}
                  audiusTrending={audiusTrending}
                  audiusLoading={audiusLoading}
                  audiusError={audiusError}
                  onRetryAudius={loadAudiusTrending}
                  onPlaySong={playSong}
                  onPlayAlbum={playAlbumTracks}
                  onOpenPlaylist={p=>navigateLibraryFolder(`playlist:${p.id}`)}
                  onOpenFolder={f=>navigateLibraryFolder(`folder:${f.id}`)}
                  onOpenLibrary={targetFolder=>navigateLibraryFolder(targetFolder||'all')}
                  onOpenAddSongs={()=>setAddSongsOpen(true)}
                  onOpenOnlineMusic={()=>setOnlineMusicOpen(true)}
                  onOpenSearch={()=>navigatePage('search')}
                  onDiscoverQuery={q=>{setSearchSeedQuery(q);navigatePage('search')}}
                  onCreatePlaylist={()=>{navigatePage('library');setTimeout(()=>document.querySelector('.newplaylist input')?.focus(),80)}}
                  onOpenContextMenu={openContextMenu}
                  getTrackSource={getTrackSource}
                  getSourceBadgeLabel={getSourceBadgeLabel}
                />
              </Suspense>
            </LazyErrorBoundary>
          )}

          {activePage==='stats'&&(
            <LazyErrorBoundary>
              <Suspense fallback={<SkeletonRows count={5}/>}>
                <WrappedStats
                  songs={enrichedSongs}
                  historyItems={historyItems}
                  playlists={playlists}
                  diaryEntries={diaryEntries}
                  onPlaySong={playSong}
                  onOpenLibrary={()=>navigateLibraryFolder('all')}
                  onOpenOnlineMusic={()=>setOnlineMusicOpen(true)}
                />
              </Suspense>
            </LazyErrorBoundary>
          )}

          {activePage==='search'&&(
            <LazyErrorBoundary>
              <Suspense fallback={<SkeletonRows count={5}/>}>
                <GlobalSearch
                  supabase={supabase}
                  songs={enrichedSongs}
                  publicSongs={publicSongs}
                  current={current}
                  playing={playing}
                  initialQuery={searchSeedQuery}
                  sourceFilter={prefs.searchSource}
                  onSourceFilterChange={src=>updatePref('searchSource',src)}
                  onPlaySong={playSong}
                  onPlayNext={playNextInQueue}
                  onAddToQueue={addToQueue}
                  onOpenContextMenu={openContextMenu}
                />
              </Suspense>
            </LazyErrorBoundary>
          )}

          {activePage==='profile'&&(
            <div className="im-profile-page im-page-enter">
              <div className="im-search-header">
                <p className="eyebrow">MORE &amp; TOOLS</p>
                <h1>More &amp; Settings</h1>
                <p className="im-home-sub">Signed in as {session.user.email}</p>
              </div>

              <div className="im-prefs-grid">
                <section className="im-pref-card">
                  <h3>Features &amp; Discovery</h3>
                  <div className="im-more-tools-grid">
                    <button type="button" onClick={()=>navigateLibraryFolder('global')}><Compass size={16}/><span>Global Music</span></button>
                    <button type="button" onClick={()=>navigateLibraryFolder('shared')}><Users size={16}/><span>Shared Library</span></button>
                    <button type="button" onClick={startSmartMix}><Sparkles size={16}/><span>Smart DJ</span></button>
                    <button type="button" onClick={()=>setDialog({type:'diary'})}><FileEdit size={16}/><span>Music Diary</span></button>
                    <button type="button" onClick={()=>navigatePage('stats')}><BarChart3 size={16}/><span>Listening Stats</span></button>
                    <button type="button" onClick={()=>setOnlineMusicOpen(true)}><Cloud size={16}/><span>Online Music</span></button>
                    <button type="button" onClick={()=>setJamOpen(true)}><Radio size={16}/><span>Jam Rooms</span></button>
                    <button type="button" onClick={()=>{navigatePage('library');setAddSongsOpen(true)}}><Upload size={16}/><span>Add Songs</span></button>
                    <button type="button" onClick={()=>navigateLibraryFolder(playlists[0]?`playlist:${playlists[0].id}`:'all')}><ListMusic size={16}/><span>Playlists ({playlists.length})</span></button>
                  </div>
                </section>

                <section className="im-pref-card">
                  <h3>Backup, Audio &amp; Account</h3>
                  <div className="im-pref-actions">
                    <button type="button" onClick={()=>document.getElementById('im-backup-file')?.click()} disabled={backupBusy}><Upload size={15}/><span>{backupBusy?'Restoring...':'Restore Backup'}</span></button>
                    <button type="button" onClick={exportLibraryBackup} disabled={backupBusy}><Download size={15}/><span>{backupBusy?'Working...':'Export Backup'}</span></button>
                    <button
                      type="button"
                      disabled={!current||Boolean(current._isOnline)}
                      onClick={downloadCurrentSong}
                      title={current&&!current._isOnline?`Download ${current.title||current.filename}`:'Play a library or global track to download'}
                    >
                      <HardDriveDownload size={15}/><span>{current&&!current._isOnline?'Download Current Song':'Download Current Song (play local track)'}</span>
                    </button>
                    <button type="button" onClick={()=>setSettingsOpen(true)}><SlidersHorizontal size={15}/><span>Audio &amp; Equalizer Settings</span></button>
                    <button type="button" onClick={()=>setDialog({type:'shortcuts'})}><Keyboard size={15}/><span>Keyboard Shortcuts</span></button>
                    {installPrompt&&<button type="button" onClick={handleInstallApp}><Download size={15}/><span>Install App</span></button>}
                    <button type="button" onClick={resetPreferences}><RotateCcw size={15}/><span>Reset Preferences</span></button>
                    <button type="button" className="im-danger-chip" onClick={signOut}><LogOut size={15}/><span>Sign Out</span></button>
                  </div>
                </section>

                <section className="im-pref-card">
                  <h3>Appearance</h3>
                  <label className="im-pref-row">
                    <span>Theme</span>
                    <select value={prefs.theme} onChange={e=>updatePref('theme',e.target.value)}>
                      <option value="monsoon">Monsoon Sunset (Default)</option>
                      <option value="neon">Neon Rain</option>
                      <option value="emerald">Emerald Dusk</option>
                      <option value="midnight">Midnight</option>
                      <option value="light">Light</option>
                    </select>
                  </label>
                  <div className="im-pref-row">
                    <span>Accent Colour</span>
                    <div className="im-accent-swatches">
                      {Object.entries(ACCENT_PRESETS).map(([key,preset])=>(
                        <button
                          type="button"
                          key={key}
                          className={`im-accent-swatch ${prefs.accent===key?'is-active':''}`}
                          style={{background:preset.primary}}
                          onClick={()=>updatePref('accent',key)}
                          title={`Accent: ${key}`}
                          aria-label={`Accent ${key}`}
                        />
                      ))}
                    </div>
                  </div>
                  <label className="im-pref-check">
                    <input type="checkbox" checked={prefs.dynamicBgEnabled} onChange={e=>updatePref('dynamicBgEnabled',e.target.checked)}/>
                    <span>Dynamic album art background</span>
                  </label>
                  <label className="im-pref-row">
                    <span>Performance / Motion</span>
                    <select value={prefs.motionIntensity} onChange={e=>updatePref('motionIntensity',e.target.value)}>
                      <option value="off">Off</option>
                      <option value="smooth">Smooth (Mobile / Fast)</option>
                      <option value="balanced">Balanced</option>
                      <option value="extreme">Extreme</option>
                    </select>
                  </label>
                </section>

                <section className="im-pref-card">
                  <h3>Player &amp; Library</h3>
                  <label className="im-pref-row">
                    <span>Player Layout</span>
                    <select value={prefs.playerLayout} onChange={e=>updatePref('playerLayout',e.target.value)}>
                      <option value="standard">Standard</option>
                      <option value="compact">Compact</option>
                    </select>
                  </label>
                  <label className="im-pref-row">
                    <span>Default Library View</span>
                    <select value={prefs.libraryView} onChange={e=>updatePref('libraryView',e.target.value)}>
                      <option value="list">List view</option>
                      <option value="grid">Grid view</option>
                    </select>
                  </label>
                  <label className="im-pref-check">
                    <input type="checkbox" checked={prefs.showLyricsByDefault} onChange={e=>updatePref('showLyricsByDefault',e.target.checked)}/>
                    <span>Show lyrics automatically in Now Playing</span>
                  </label>
                  <label className={`im-pref-check ${!sharingSupported?'is-disabled':''}`}>
                    <input
                      type="checkbox"
                      checked={Boolean(prefs.shareNewUploads && sharingSupported)}
                      disabled={!sharingSupported}
                      onChange={e=>updatePref('shareNewUploads',e.target.checked)}
                    />
                    <span>Share my new uploads with everyone</span>
                  </label>
                  {!sharingSupported&&<small className="im-shared-disabled-note">Sharing not enabled yet — apply the Shared Library migration to enable community sharing.</small>}
                </section>
              </div>
              <input id="im-backup-file" type="file" accept=".json,application/json" style={{display:'none'}} onChange={restoreLibraryBackup}/>
            </div>
          )}

          {activePage==='library'&&<div className="im-library-page im-page-enter">

          <div className="im-library-heading">

            <p className="eyebrow">YOUR MUSIC LIBRARY</p>

            <h1>{heading}</h1>

          </div>

          <div className="toolbar">

            <div className="search"><Search size={17}/><input placeholder="Filter by title, artist, album or filename" value={search} onChange={e=>setSearch(e.target.value)}/></div>

            <div className="im-toolbar-right">

              <select value={sort} onChange={e=>{setSort(e.target.value);updatePref('librarySort',e.target.value);}} aria-label="Sort songs">

                <option value="newest">Recently Added</option>
                <option value="recent">Recently Played</option>
                <option value="az">Title A-Z</option>
                <option value="za">Title Z-A</option>
                <option value="artist">Artist A-Z</option>
                <option value="duration">Duration</option>
                <option value="favorites">Favourites</option>
                <option value="plays">Most played</option>

              </select>

              <div className="im-view-switch" role="group" aria-label="Library view mode">
                <button
                  type="button"
                  className={prefs.libraryView==='list'?'is-active':''}
                  onClick={()=>updatePref('libraryView','list')}
                  title="List view"
                  aria-label="List view"
                >
                  <List size={16}/>
                </button>
                <button
                  type="button"
                  className={prefs.libraryView==='grid'?'is-active':''}
                  onClick={()=>updatePref('libraryView','grid')}
                  title="Grid view"
                  aria-label="Grid view"
                >
                  <LayoutGrid size={16}/>
                </button>
              </div>

              <span>{busy?'Working...':`${visible.length} songs`}</span>

            </div>

          </div>

          {(visible.length>0||currentFolderId())&&(
            <div className="im-select-row-top">
              {visible.length>0&&(
                <button
                  type="button"
                  className={`im-btn ${selectionMode?'im-btn-primary':''}`}
                  onClick={()=>{
                    if(selectionMode){
                      exitSelectionMode();
                    }else{
                      lastSelectedIndexRef.current=null;
                      setSelectionMode(true);
                    }
                  }}
                >
                  {selectionMode?'Done selecting':'Select songs'}
                </button>
              )}
              {currentFolderId()&&(()=>{
                const activeFolderObj=[...folders,...publicFolders].find(f=>f.id===currentFolderId());
                return activeFolderObj?(
                  <button
                    type="button"
                    className="im-btn im-folder-menu-trigger"
                    aria-label="Folder options"
                    aria-haspopup="menu"
                    onClick={e=>openContextMenu(e,'folder',activeFolderObj)}
                  >
                    <MoreHorizontal size={16}/><span>Folder</span>
                  </button>
                ):null;
              })()}
              {selectionMode&&visible.length>0&&(
                <label className="im-select-all">
                  <input
                    type="checkbox"
                    checked={visible.length>0&&visible.every(song=>selectedSongIds.has(song.id))}
                    onChange={toggleSelectVisible}
                  />
                  <span>Select all ({visible.length})</span>
                </label>
              )}
              {selectionMode&&visible.length>0&&<small className="im-select-hint">Tip: Shift+Click selects a range &middot; Esc cancels</small>}
            </div>
          )}

          {selectionMode&&(()=>{
            const selSongs=getSelectedVisibleSongs();
            const selIds=selSongs.map(s=>s.id);
            const hasSelection=selSongs.length>0;
            const ownedSel=selSongs.filter(s=>isOwnedSong(s));
            const ownedIds=ownedSel.map(s=>s.id);
            const allFaved=hasSelection&&selSongs.every(s=>isSongFavouritedByUser(s,sharedFavIds));
            return (
              <div className="im-bulk-bar-floating im-glass" role="toolbar" aria-label="Bulk selection actions">
                <div className="im-bulk-bar-top">
                  <div className="im-bulk-bar-top-left">
                    <span className="im-selected-count">
                      {bulkProgress?`${bulkProgress.label}: ${bulkProgress.done}/${bulkProgress.total}`:`${selSongs.length} selected`}
                    </span>
                  </div>
                  <div className="im-bulk-bar-top-actions">
                    <button type="button" onClick={selectAllVisible} disabled={!!bulkProgress||visible.length===0}>Select all</button>
                    <button type="button" onClick={clearSelection} disabled={!!bulkProgress||!hasSelection}>Clear</button>
                    <button type="button" className="im-bulk-close-btn" aria-label="Exit select mode" onClick={exitSelectionMode}>
                      <X size={16}/>
                    </button>
                  </div>
                </div>
                <div className="im-bulk-actions-scroll">
                  {folder==='trash'?(
                    <>
                      <button type="button" onClick={bulkRestoreSelected} disabled={!!bulkProgress||!hasSelection}><RotateCcw size={15}/><span>Restore</span></button>
                      <button type="button" className="im-bulk-delete" onClick={bulkPermanentlyDeleteSelected} disabled={!!bulkProgress||!hasSelection}><Trash2 size={15}/><span>Delete Forever</span></button>
                    </>
                  ):(
                    <>
                      <button type="button" onClick={()=>openBulkPicker('playlist')} disabled={!!bulkProgress||!hasSelection}><ListPlus size={15}/><span>Add to playlist</span></button>
                      <button type="button" onClick={()=>openBulkPicker('copyFolder')} disabled={!!bulkProgress||!hasSelection}><Copy size={15}/><span>Copy to folder</span></button>
                      <button type="button" onClick={()=>openBulkPicker('moveFolder')} disabled={!!bulkProgress||!hasSelection||!ownedIds.length}><FolderInput size={15}/><span>Move to folder</span></button>
                      <button
                        type="button"
                        className={!sharingSupported?'is-disabled':''}
                        aria-disabled={!sharingSupported}
                        onClick={()=>{
                          if(!sharingSupported){
                            setNotice("Sharing isn't set up yet.");
                            return;
                          }
                          requestShareSongs(selIds,true);
                        }}
                        disabled={!!bulkProgress||!hasSelection}
                      >
                        <Share2 size={15}/><span>Copy to Shared</span>
                      </button>
                      <button type="button" onClick={bulkPlayNextSelected} disabled={!!bulkProgress||!hasSelection}><ListStart size={15}/><span>Play next</span></button>
                      <button type="button" onClick={bulkAddToQueueSelected} disabled={!!bulkProgress||!hasSelection}><ListMusic size={15}/><span>Queue</span></button>
                      <button type="button" onClick={bulkFavoriteSelected} disabled={!!bulkProgress||!hasSelection}>
                        <Heart size={15} fill={allFaved?'currentColor':'none'}/><span>{allFaved?'Unlike':'Like'}</span>
                      </button>
                      <button type="button" className="im-bulk-delete" onClick={bulkDeleteSelected} disabled={!!bulkProgress||!hasSelection}><Trash2 size={15}/><span>Delete</span></button>
                      <button type="button" onClick={()=>setBulkMoreOpen(true)} disabled={!!bulkProgress||!hasSelection}><MoreHorizontal size={15}/><span>More</span></button>
                    </>
                  )}
                </div>
              </div>
            );
          })()}

          <NativeAd />

          {busy && visible.length===0 ? (
            <SkeletonRows count={6}/>
          ) : (
            <VirtualSongList
              items={visible.map(s=>(!s.artwork&&localArtMap[s.id])?{...s,artwork:localArtMap[s.id]}:s)}
              view={prefs.libraryView}
              listKey={`${folder}|${sort}|${search.trim()}`}
              emptyContent={
                <EmptyState
                  icon={<Music2 size={34}/>}
                  title={
                    search.trim()
                      ? `No songs matching "${search.trim()}"`
                      : folder==='trash'
                        ? 'Recently Deleted is empty'
                        : folder==='favorites'
                          ? 'No favourite songs yet'
                          : folder==='recent'
                            ? 'No recently played songs yet'
                            : folder.startsWith('playlist:')
                              ? 'This playlist has no songs yet'
                              : folder.startsWith('folder:')
                                ? 'This folder is empty'
                                : folder==='shared'
                                  ? 'No shared tracks available yet'
                                  : 'Your library is waiting'
                  }
                  description={
                    search.trim()
                      ? 'Clear the search filter or try another keyword.'
                      : folder==='trash'
                        ? 'Deleted songs will appear here so you can restore them.'
                        : folder==='favorites'
                          ? 'Tap the heart on any song to save it to your favourites.'
                          : folder==='recent'
                            ? 'Play any song from your library or Online Music to build your history.'
                            : folder.startsWith('playlist:')
                              ? 'Open any song menu and choose "Add to Playlist" to build this playlist.'
                              : 'Upload audio files, import a ZIP archive, or explore Online Music.'
                  }
                  actions={
                    search.trim()
                      ? [{label:'Clear Search',primary:true,onClick:()=>setSearch('')}]
                      : folder==='trash'||folder==='favorites'||folder==='recent'||folder.startsWith('playlist:')
                        ? [
                            {label:'Browse All Songs',primary:true,onClick:()=>navigateLibraryFolder('all')},
                            {label:'Explore Online Music',onClick:()=>setOnlineMusicOpen(true)}
                          ]
                        : [
                            {label:'Upload Song',primary:true,onClick:()=>setAddSongsOpen(true)},
                            {label:'Explore Online Music',onClick:()=>setOnlineMusicOpen(true)}
                          ]
                  }
                />
              }
              renderItem={(s,idx)=>(
                <SongRow
                  key={s.id}
                  song={s}
                  index={idx}
                  view={prefs.libraryView}
                  isActive={current?.id===s.id}
                  isPlaying={playing}
                  isTrash={folder==='trash'}
                  showFolderLabel={folder==='all'}
                  showOwnerBadge={folder==='shared'||s._isOwner===false}
                  isFavourited={isSongFavouritedByUser(s,sharedFavIds)}
                  folderName={folders.find(f=>f.id===s.folder_id)?.name||'Unfiled'}
                  selectionMode={selectionMode}
                  isSelected={selectedSongIds.has(s.id)}
                  isEditingInline={editingSongId===s.id}
                  onToggleSelect={toggleSongSelection}
                  onPlay={playSong}
                  onToggleFav={toggleFav}
                  onRestore={restoreSong}
                  onPermanentDelete={songItem=>setDialog({type:'permanent',song:songItem})}
                  onOpenContextMenu={(e,songItem)=>openContextMenu(e,'song',songItem)}
                  onStartInlineEdit={id=>setEditingSongId(id)}
                  onSaveInlineEdit={saveInlineSongMetadata}
                  onCancelInlineEdit={()=>setEditingSongId(null)}
                  onLongPressStart={startSongLongPress}
                  onLongPressCancel={cancelSongLongPress}
                  onClickCapture={handleSongClickCapture}
                />
              )}
            />
          )}

          </div>}

        </section>

      </div>
        );
      })()}

      {pickerOpen&&(()=>{

        const fid=currentFolderId();

        const fo=folders.find(x=>x.id===fid);

        const q=pickerSearch.trim().toLowerCase();

        const list=songs.filter(x=>!x.deleted_at&&x.folder_id!==fid&&(!q||[x.title,x.artist,x.album,x.filename].some(v=>String(v||'').toLowerCase().includes(q))));

        const allOn=list.length>0&&list.every(x=>pickerSel.includes(x.id));

        return (

          <div className="im-picker-backdrop" onClick={()=>setPickerOpen(false)}>

            <div className="im-picker" onClick={e=>e.stopPropagation()}>

              <div className="im-picker-head">

                <div><b>Add songs to {fo?fo.name:'folder'}</b><small>Pick from your library</small></div>

                <button type="button" className="im-q-btn" onClick={()=>setPickerOpen(false)}>Close</button>

              </div>

              <input className="im-picker-search" type="text" placeholder="Search songs" value={pickerSearch} onChange={e=>setPickerSearch(e.target.value)}/>

              <div className="im-picker-tools">

                <button type="button" className="im-q-btn" onClick={()=>setPickerSel(allOn?[]:list.map(x=>x.id))}>{allOn?'Clear all':'Select all ('+list.length+')'}</button>

                <span>{pickerSel.length} selected</span>

              </div>

              <div className="im-picker-list">

                {list.map(x=>{

                  const on=pickerSel.includes(x.id);

                  const other=folders.find(y=>y.id===x.folder_id);

                  return (

                    <label key={x.id} className={'im-picker-row'+(on?' is-on':'')}>

                      <input type="checkbox" checked={on} onChange={()=>setPickerSel(items=>on?items.filter(id=>id!==x.id):[...items,x.id])}/>

                      <span className="im-picker-text"><b>{x.title||x.filename}</b><small>{x.artist||x.filename}{other?' | in '+other.name:''}</small></span>

                    </label>

                  );

                })}

                {!list.length&&<p className="im-queue-empty">{q?'No songs match your search.':'Every song is already in this folder.'}</p>}

              </div>

              <div className="im-picker-foot">

                <button type="button" className="im-add-btn" disabled={!pickerSel.length} onClick={addPickedSongsToFolder}>

                  {pickerSel.length?('Add '+pickerSel.length+(pickerSel.length===1?' song':' songs')):'Select songs'}

                </button>

              </div>

            </div>

          </div>

        );

      })()}

      {addTo&&(()=>{

        const kind=addTo.kind;

        const song=(kind==='public'?publicSongs:[...songs,...sharedSongs,...publicSongs]).find(x=>x.id===addTo.id);

        if(!song)return null;

        const q=addToSearch.trim().toLowerCase();

        let items=[];

        if(kind==='public'){

          items=publicFolders.map(x=>({id:x.id,name:x.name,raw:x,

            count:publicFolderSongs.filter(l=>l.folder_id===x.id).length,

            on:publicFolderSongs.some(l=>l.folder_id===x.id&&l.shared_song_id===song.id)}));

        }else if(kind==='folder'){

          items=folders.filter(isMyFolder).map(x=>({id:x.id,name:x.name,raw:x,

            count:libraryCounts.byFolder?.[x.id]??0,

            on:song.folder_id===x.id}));

        }else{

          items=playlists.map(x=>({id:x.id,name:x.name,raw:x,

            count:libraryCounts.byPlaylist?.[x.id]??0,

            on:(x.song_ids||[]).includes(song.id)||(x.shared_song_ids||[]).includes(song.id)}));

        }

        items=items.filter(i=>!q||String(i.name||'').toLowerCase().includes(q));

        const title=kind==='playlist'?'Add to playlist':'Add to folder';

        const toggle=it=>{

          if(kind==='public')togglePublicFolderSong(song,it.raw);

          else if(kind==='folder')assignSongFolder(song,it.on?null:it.id);

          else addSongToPlaylist(song,it.raw,it.on);

        };

        return (

          <div className="im-addto-backdrop" onClick={()=>setAddTo(null)}>

            <div className="im-addto" onClick={e=>e.stopPropagation()}>

              <div className="im-addto-head">

                <div><b>{title}</b><small>{song.title||song.filename}</small></div>

                <button type="button" className="im-q-btn" onClick={()=>setAddTo(null)}>Done</button>

              </div>

              <input className="im-addto-search" type="text" placeholder={kind==='playlist'?'Find a playlist':'Find a folder'} value={addToSearch} onChange={e=>setAddToSearch(e.target.value)}/>

              <div className="im-addto-list">

                {items.map(it=>(

                  <button type="button" key={it.id} className={'im-addto-row'+(it.on?' is-on':'')} onClick={()=>toggle(it)}>

                    <span className="im-addto-ico">{kind==='playlist'?<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M4 7h12M4 12h12M4 17h8" stroke="currentColor" stroke-width="2" stroke-linecap="round" fill="none"/><path d="M18 14.5v5l4-2.5z" fill="currentColor"/></svg>:<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M3 6.5A1.5 1.5 0 0 1 4.5 5H9l2 2.5h8.5A1.5 1.5 0 0 1 21 9v8.5a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 17.5z" fill="currentColor"/></svg>}</span>

                    <span className="im-addto-text"><b>{it.name}</b><small>{it.count} {it.count===1?'song':'songs'}</small></span>

                    <span className="im-addto-check">{it.on?<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" fill="none"/></svg>:null}</span>

                  </button>

                ))}

                {!items.length&&<p className="im-sub-empty">{q?'Nothing matches your search.':(kind==='playlist'?'No playlists yet.':'No folders yet.')}</p>}

              </div>

            </div>

          </div>

        );

      })()}

      {queueOpen&&<div className="im-queue-panel" role="dialog" aria-label="Play queue and history">
        <div className="im-queue-head">
          <div className="im-queue-tabs">
            <button type="button" className={queueTab==='queue'?'active':''} onClick={()=>setQueueTab('queue')}>Up next ({smartQueue.length})</button>
            <button type="button" className={queueTab==='history'?'active':''} onClick={()=>setQueueTab('history')}>History ({historyItems.length})</button>
          </div>
          <span>
            {queueTab==='queue'&&smartQueue.length>1&&<button type="button" className="im-q-btn" onClick={shuffleQueue} title="Shuffle queue">Shuffle</button>}
            {queueTab==='queue'&&smartQueue.length>0&&<button type="button" className="im-q-btn" onClick={clearQueue} title="Clear upcoming queue">Clear</button>}
            {queueTab==='history'&&historyItems.length>0&&<button type="button" className="im-q-btn" onClick={()=>setHistoryItems([])} title="Clear playback history">Clear</button>}
            <button type="button" className="im-q-btn" aria-label="Close queue" title="Close queue" onClick={()=>setQueueOpen(false)}>&times;</button>
          </span>
        </div>

        {current&&queueTab==='queue'&&(
          <div className="im-queue-now" onClick={()=>{setQueueOpen(false);setNowPlayingOpen(true);}}>
            <TrackArtwork track={current} size={38}/>
            <div className="im-queue-now-meta">
              <div className="im-queue-now-label">
                <span className={`im-source-pill is-${getTrackSource(current)}`}>{getSourceBadgeLabel(current)}</span>
                <span>{playing?'Now Playing':'Paused'}</span>
              </div>
              <b>{current.title||current.filename}</b>
              <small>{current.artist||current.filename}</small>
            </div>
          </div>
        )}

        {queueTab==='queue'?(
          smartQueue.length?<ol className="im-queue-list">
            {smartQueue.map((q,i)=>{
              const s=(getTrackSource(q)==='personal'?songs.find(x=>x.id===q.id):null)||q;
              const src=getTrackSource(s);
              const isDragging=dragQueueIndex===i;
              const isDragOver=dragOverQueueIndex===i&&dragQueueIndex!==null&&dragQueueIndex!==i;
              return <li
                key={q.id+'-'+i}
                className={`im-queue-row ${isDragging?'is-dragging':''} ${isDragOver?'is-drag-over':''}`}
                draggable
                onDragStart={e=>{
                  setDragQueueIndex(i);
                  if(e.dataTransfer){
                    e.dataTransfer.effectAllowed='move';
                    e.dataTransfer.setData('text/plain',String(i));
                  }
                }}
                onDragOver={e=>{
                  e.preventDefault();
                  if(dragQueueIndex!==null&&dragOverQueueIndex!==i)setDragOverQueueIndex(i);
                }}
                onDragLeave={()=>{if(dragOverQueueIndex===i)setDragOverQueueIndex(null)}}
                onDrop={e=>{
                  e.preventDefault();
                  const from=dragQueueIndex!==null?dragQueueIndex:Number(e.dataTransfer?.getData('text/plain'));
                  if(Number.isInteger(from)&&from>=0&&from<smartQueue.length&&from!==i){
                    moveQueueItem(from,i);
                  }
                  setDragQueueIndex(null);
                  setDragOverQueueIndex(null);
                }}
                onDragEnd={()=>{setDragQueueIndex(null);setDragOverQueueIndex(null)}}
                onContextMenu={e=>openContextMenu(e,'queue',{item:s,index:i})}
              >
                <span className="im-q-grip" title="Drag to reorder" aria-hidden="true"><GripVertical size={14}/></span>
                <button type="button" className="im-q-title" onClick={()=>{
                  setSmartQueue(items=>items.filter((_,n)=>n!==i));
                  preloadedRef.current=null;
                  playSong(s);
                }}>
                  <span className={`im-source-pill is-${src}`}>{getSourceBadgeLabel(s)}</span>
                  <span className="im-q-text">
                    <b>{s.title||s.filename}</b>
                    {s.artist&&<small>{s.artist}</small>}
                  </span>
                </button>
                <div className="im-q-controls">
                  <button type="button" className="im-q-move" disabled={i===0} title="Move up" aria-label="Move up" onClick={()=>moveQueueItem(i,i-1)}><ChevronUp size={14}/></button>
                  <button type="button" className="im-q-move" disabled={i===smartQueue.length-1} title="Move down" aria-label="Move down" onClick={()=>moveQueueItem(i,i+1)}><ChevronDown size={14}/></button>
                  <button type="button" className="im-q-more" title="Song options" aria-label={`Options for ${s.title||s.filename}`} onClick={e=>{e.stopPropagation();openContextMenu(e,'queue',{item:s,index:i})}}><MoreHorizontal size={15}/></button>
                  <button type="button" className="im-q-x" title="Remove from queue" aria-label="Remove from queue" onClick={()=>removeFromQueue(i)}>&times;</button>
                </div>
              </li>;
            })}
          </ol>:<EmptyState title="Queue is empty" description="Right-click any song or use Add to Queue to build your Up Next list."/>
        ):(
          historyItems.length?<ol className="im-queue-list">
            {historyItems.map((h,i)=>{
              const src=getTrackSource(h);
              return <li key={h.id+'-hist-'+i} className="im-queue-row" onContextMenu={e=>openContextMenu(e,'song',h)}>
                <button type="button" className="im-q-title" onClick={()=>{
                  const match=src==='personal'?songs.find(x=>x.id===h.id):null;
                  playSong(match||h);
                }}>
                  <span className={`im-source-pill is-${src}`}>{getSourceBadgeLabel(h)}</span>
                  <span className="im-q-text">
                    <b>{h.title}</b>
                    {h.artist&&<small>{h.artist}</small>}
                  </span>
                </button>
                <div className="im-q-controls">
                  <button type="button" className="im-q-more" title="Song options" aria-label={`Options for ${h.title}`} onClick={e=>{e.stopPropagation();const match=src==='personal'?songs.find(x=>x.id===h.id):null;openContextMenu(e,'song',match||h)}}><MoreHorizontal size={15}/></button>
                  <button type="button" className="im-q-btn" title="Add to queue" onClick={()=>{
                    const match=src==='personal'?songs.find(x=>x.id===h.id):null;
                    addToQueue(match||h);
                    setNotice(`Added to queue: ${h.title}`);
                  }}>+Q</button>
                </div>
              </li>;
            })}
          </ol>:<EmptyState title="No history yet" description="Tracks you play appear here so you can jump right back in."/>
        )}
      </div>}

      {(current || ADS_ENABLED)&&<div className="im-mini-dock">{current&&<PlayerErrorBoundary onReset={()=>stopAllPlayback(true)}><nav
        ref={miniPlayerRef}
        className={`im-mini-player ${playing?'is-playing':'is-idle'} ${miniDragY?'is-swiping':''}`}
        style={{
          ...(prefs.dynamicBgEnabled&&artPalette?{
            background:`linear-gradient(125deg, ${artPalette[0]} 0%, rgba(13,19,34,.94) 58%, ${artPalette[1]} 100%)`
          }:{}),
          ...(miniDragY?{transform:`translate3d(0, ${miniDragY.toFixed(1)}px, 0)`}:{})
        }}
        onTouchStart={e=>{
          if(e.target.closest('button, input'))return;
          const pt=e.touches?.[0];
          if(pt)miniSwipeRef.current={y:pt.clientY};
        }}
        onTouchMove={e=>{
          if(!miniSwipeRef.current)return;
          const pt=e.touches?.[0];
          if(!pt)return;
          const dy=pt.clientY-miniSwipeRef.current.y;
          const damped=dy<0?dy:Math.pow(dy,0.48);
          setMiniDragY(Math.max(-96,Math.min(22,damped)));
        }}
        onTouchEnd={()=>{
          if(!miniSwipeRef.current)return;
          const dy=miniDragY;
          miniSwipeRef.current=null;
          setMiniDragY(0);
          if(dy<-42)setNowPlayingOpen(true);
        }}
        onTouchCancel={()=>{
          miniSwipeRef.current=null;
          setMiniDragY(0);
        }}
      >
        <button type="button" className="im-mini-handle" aria-label="Expand Now Playing" onClick={()=>setNowPlayingOpen(true)}/>
        <div className={`im-mini-art ${playing?'is-playing':''}`} onClick={()=>setNowPlayingOpen(true)}>
          <TrackArtwork track={current} size={48} className="im-mini-art-img"/>
        </div>
        <div className="im-mini-mid" onClick={()=>setNowPlayingOpen(true)}>
          {(()=>{
            const meta=cleanTrackTitle(current.title||current.filename,current.artist||'');
            const isLong=meta.title.length>24;
            return (
              <>
                {isLong
                  ?<span className="im-marquee-wrap im-marquee-left"><b className="im-marquee-track" title={meta.title}>{meta.title}</b></span>
                  :<b>{meta.title}</b>}
                <small>{meta.artist||cleanTrackTitle(current.filename||'').title||'Isai Mazhai'}</small>
              </>
            );
          })()}
        </div>
        <div className="im-mini-controls">
          <button type="button" className="im-mini-btn im-mini-prev" onClick={()=>playStep(-1)} title="Previous">
            <SkipBack size={18}/>
          </button>
          <button type="button" className="im-mini-btn im-mini-play im-play-morph" onClick={togglePlayPause} title={playing?'Pause':'Play'}>
            {playing?<Pause size={18}/>:<Play size={18}/>}
          </button>
          <button type="button" className="im-mini-btn im-mini-next" onClick={()=>playStep(1)} title="Next">
            <SkipForward size={18}/>
          </button>
        </div>
        <MiniPlayerProgress duration={duration} playing={playing} isOffMotion={motion.isOff} onSeek={seekUnified}/>
        <div className="im-mini-actions">
          {['personal','global'].includes(getTrackSource(current))&&(()=>{
            const curSong=songs.find(x=>x.id===current.id)||sharedSongs.find(x=>x.id===current.id)||current;
            const liked=isSongFavouritedByUser(curSong,sharedFavIds);
            return (
              <button
                type="button"
                className={`im-mini-btn im-mini-heart im-heart-btn ${liked?'liked':''}`}
                title={liked?'Remove from Favourites (L)':'Add to Favourites (L)'}
                aria-label="Toggle favourite"
                onClick={()=>toggleFav(curSong)}
              >
                <Heart size={18} fill={liked?'currentColor':'none'}/>
              </button>
            );
          })()}
          <button type="button" className="im-mini-btn im-mini-expand" title="Open Full-Screen Now Playing" onClick={()=>setNowPlayingOpen(true)}>
            <Maximize2 size={18}/>
          </button>
          <button type="button" className="im-mini-btn im-mini-mute" title={muted?'Unmute (M)':'Mute (M)'} onClick={()=>setMuted(v=>!v)}>
            {muted?<VolumeX size={18}/>:<Volume2 size={18}/>}
          </button>
          <button type="button" className="im-mini-btn im-mini-close" title="Close player" onClick={()=>stopAllPlayback(true)}>
            <X size={18}/>
          </button>
        </div>
      </nav></PlayerErrorBoundary>}<BannerAd /></div>}

    <Suspense fallback={null}>
      {commandOpen&&<CommandPalette
        open={commandOpen}
        onClose={()=>setCommandOpen(false)}
        songs={songs}
        publicSongs={publicSongs}
        folders={folders}
        playlists={playlists}
        onPlaySong={playSong}
        onOpenFolder={navigateLibraryFolder}
        onOpenPage={navigatePage}
        onOpenFullSearch={term=>{setSearchSeedQuery(term||'');navigatePage('search')}}
        onRunAction={act=>{
          if(act==='upload'){setAddSongsOpen(true);}
          else if(act==='createPlaylist'){navigatePage('library');setTimeout(()=>document.querySelector('.newplaylist input')?.focus(),60);}
          else if(act==='createFolder'){addFolder();}
          else if(act==='toggleQueue'){setQueueOpen(v=>!v);}
          else if(act==='smartDj'){startSmartMix();}
          else if(act==='openOnline'){setOnlineMusicOpen(true);}
          else if(act==='openJam'){setJamOpen(true);}
          else if(act==='openSettings'){setSettingsOpen(true);}
          else if(act.startsWith('motion:')){
            const level=act.split(':')[1]||'balanced';
            updatePref('motionIntensity',level);
            addToast({message:`Motion intensity: ${level}`,variant:'info'});
          }
        }}
      />}
    </Suspense>

    {addSongsOpen&&(
      <div
        className="modal-backdrop im-modal-backdrop im-add-songs-backdrop"
        role="dialog"
        aria-modal="true"
        aria-label="Add Songs"
        onClick={()=>setAddSongsOpen(false)}
      >
        <div
          className="app-modal im-modal-panel im-add-songs-modal im-glass"
          onClick={e=>e.stopPropagation()}
          onKeyDown={e=>{
            if(e.key==='Escape'){e.stopPropagation();setAddSongsOpen(false);return;}
            if(e.key!=='Tab')return;
            const focusables=e.currentTarget.querySelectorAll('button:not([disabled]), select:not([disabled]), input:not([hidden]):not([disabled]), a[href], [tabindex]:not([tabindex="-1"])');
            if(!focusables.length)return;
            const first=focusables[0];
            const last=focusables[focusables.length-1];
            if(e.shiftKey&&document.activeElement===first){e.preventDefault();last.focus();}
            else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first.focus();}
          }}
        >
          <div className="im-add-songs-heading">
            <div><p className="eyebrow">YOUR MUSIC LIBRARY</p><h2>Add Songs</h2><p>Upload audio files or import a ZIP archive.</p></div>
            <button type="button" autoFocus className="iconbtn" onClick={()=>setAddSongsOpen(false)} aria-label="Close Add Songs"><X size={19}/></button>
          </div>
          <label className="im-upload-label" htmlFor="im-upload-folder">Save songs to</label>
          <select id="im-upload-folder" value={uploadFolderId} onChange={e=>setUploadFolderId(e.target.value)}>
            <option value="">Main library</option>
            {folders.map(f=><option key={f.id} value={f.id}>{f.name}</option>)}
          </select>
          <label className={`im-pref-check im-upload-share-toggle ${!sharingSupported?'is-disabled':''}`}>
            <input
              type="checkbox"
              checked={Boolean(prefs.shareNewUploads && sharingSupported)}
              disabled={!sharingSupported}
              onChange={e=>updatePref('shareNewUploads',e.target.checked)}
            />
            <span>Share my new uploads with everyone</span>
          </label>
          {!sharingSupported&&<small className="im-shared-disabled-note">Sharing not enabled yet — apply the Shared Library migration first.</small>}
          <div className="im-upload-actions">
            <button type="button" onClick={()=>fileInput.current?.click()} disabled={busy}><Upload size={17}/> Choose audio files</button>
            <button type="button" className="primary" onClick={()=>zipInput.current?.click()} disabled={busy}><CloudUpload size={17}/> Import ZIP</button>
          </div>
          <input ref={fileInput} hidden type="file" multiple accept="audio/*,.m4a,.flac,.opus" onChange={e=>{uploadFiles(e.target.files,uploadFolderId||null);e.target.value=''}}/>
          <input ref={zipInput} hidden type="file" accept=".zip,application/zip" onChange={e=>{if(e.target.files[0])importZip(e.target.files[0]);e.target.value=''}}/>
          {busy&&<p className="im-upload-status">Uploading songs...</p>}
          <section className="im-import-studio">
            <div className="im-import-title">
              <div>
                <p className="eyebrow">MEDIA TOOLS</p>
                <h3>Import Studio</h3>
                <p>Convert videos to MP3, download files or save them to your library.</p>
              </div>
              <span className="im-import-tag">BETA</span>
            </div>
            <input
              ref={studioInput}
              hidden
              type="file"
              multiple
              accept="audio/*,video/*,.mkv,.webm,.avi,.mov"
              onChange={e=>{prepareStudioFiles(e.target.files);e.target.value='';}}
            />
            <button
              type="button"
              className="im-studio-select"
              onClick={()=>studioInput.current?.click()}
              disabled={studioBusy || busy}
            >
              <Upload size={17}/> Choose audio or video files
            </button>
            {studioStatus && <p className="im-studio-status">{studioStatus}</p>}
            {studioItems.length > 0 && (
              <>
                <div className="im-studio-list">
                  {studioItems.map(item=>(
                    <div className="im-studio-item" key={item.id}>
                      <div className="im-studio-file">
                        <b>{item.name}</b>
                        <small>{item.status} &middot; {(item.file.size / 1048576).toFixed(2)} MB</small>
                      </div>
                      <button type="button" onClick={()=>downloadStudioItem(item)} disabled={studioBusy}>Download</button>
                      <button
                        type="button"
                        className="im-studio-remove"
                        onClick={()=>setStudioItems(old=>old.filter(x=>x.id!==item.id))}
                        disabled={studioBusy}
                        aria-label={`Remove ${item.name}`}
                      >
                        <X size={15}/>
                      </button>
                    </div>
                  ))}
                </div>
                <div className="im-studio-actions">
                  <button type="button" onClick={downloadStudioZip} disabled={studioBusy}>Download all as ZIP</button>
                  <button type="button" className="primary" onClick={saveStudioToLibrary} disabled={studioBusy || busy}>Save to music library</button>
                  <button type="button" onClick={()=>setStudioItems([])} disabled={studioBusy}>Clear</button>
                </div>
              </>
            )}
            <div className="im-studio-youtube">
              <b>Zip folder downloader</b>
              <p>Open the external downloader to prepare a ZIP folder. Import the downloaded ZIP into Isai Mazhai using the Import ZIP option above.</p>
              <a className="im-zip-downloader-link" href="https://oneforalldownloader.com/" target="_blank" rel="noopener noreferrer">
                Open Zip folder downloader &rarr;
              </a>
            </div>
          </section>
          <p className="im-upload-help">If a duplicate is found, you can choose to save both copies or keep the existing one.</p>
        </div>
      </div>
    )}

    {settingsOpen&&<div className="eq-modal-backdrop" onClick={()=>setSettingsOpen(false)}>
      <div className="eq-modal settings-modal" onClick={e=>e.stopPropagation()}>
        <div className="eq-modal-title">
          <h3>Player Settings</h3>
          <button type="button" onClick={()=>setSettingsOpen(false)}>Close</button>
        </div>
        <div className="settings-section">
          <label className="player-select">Playback Speed
            <select value={speed} onChange={e=>setSpeed(Number(e.target.value))}>
              <option value="0.5">0.5x</option><option value="0.75">0.75x</option>
              <option value="1">1x</option><option value="1.25">1.25x</option>
              <option value="1.5">1.5x</option><option value="1.75">1.75x</option><option value="2">2x</option>
            </select>
          </label>
          <label className="player-select">Sleep Timer
            <select value={sleepMinutes} onChange={e=>startSleepTimer(Number(e.target.value))}>
              <option value="0">Off</option><option value="15">15 min</option>
              <option value="30">30 min</option><option value="60">60 min</option>
            </select>
          </label>
          <label className="player-select">Performance / Motion
            <select value={prefs.motionIntensity} onChange={e=>updatePref('motionIntensity',e.target.value)}>
              <option value="off">Off</option>
              <option value="smooth">Smooth (Mobile / Fast)</option>
              <option value="balanced">Balanced</option>
              <option value="extreme">Extreme</option>
            </select>
          </label>
          <label className={`im-pref-check ${!sharingSupported?'is-disabled':''}`}>
            <input
              type="checkbox"
              checked={Boolean(prefs.shareNewUploads && sharingSupported)}
              disabled={!sharingSupported}
              onChange={e=>updatePref('shareNewUploads',e.target.checked)}
            />
            <span>Share my new uploads with everyone</span>
          </label>
          {sharingSupported
            ? <small className="im-shared-disabled-note">Shared Library is active. Your songs stay private until you enable this or copy songs to Shared.</small>
            : <small className="im-shared-disabled-note">Sharing isn&apos;t set up yet (apply the SQL migration to enable it).</small>}
          <div className="transition-controls">
            <button
              type="button"
              aria-pressed={transitionMode==='crossfade'}
              className={transitionMode==='crossfade'?'player-active':''}
              onClick={()=>{
                if(transitionMode==='crossfade'){
                  cancelFadeAnimation();
                  updatePrefsPatch({transitionMode:'gapless',crossfadeSeconds:0});
                }else{
                  updatePrefsPatch({transitionMode:'crossfade',crossfadeSeconds:crossfadeSeconds||4});
                }
              }}
            >
              Crossfade {transitionMode==='crossfade'?'ON':'OFF'}
            </button>
            <button
              type="button"
              aria-pressed={transitionMode==='gapless'}
              className={transitionMode==='gapless'?'player-active':''}
              onClick={()=>{
                cancelFadeAnimation();
                if(transitionMode==='gapless'){
                  updatePrefsPatch({transitionMode:'off',crossfadeSeconds:0});
                }else{
                  updatePrefsPatch({transitionMode:'gapless',crossfadeSeconds:0});
                }
              }}
            >
              Gapless {transitionMode==='gapless'?'ON':'OFF'}
            </button>
            {transitionMode==='crossfade'&&(
              <label>Fade {crossfadeSeconds}s
                <input
                  type="range"
                  min="1"
                  max="10"
                  value={crossfadeSeconds}
                  onChange={e=>updatePrefsPatch({transitionMode:'crossfade',crossfadeSeconds:Number(e.target.value)})}
                />
              </label>
            )}
          </div>
          <div className="eq-panel">
            <div className="eq-heading">
              <b>10-Band Equalizer</b>
              <button type="button" onClick={()=>setEqEnabled(v=>!v)} className={eqEnabled?'eq-toggle active':'eq-toggle'}>{eqEnabled?'ON':'OFF'}</button>
              <button type="button" onClick={()=>{setEqBands(Array(10).fill(0));setEqPresetName('Flat');setEqEnabled(false)}} className="eq-reset">Reset</button>
            </div>
            {current&&['youtube','spotify'].includes(getTrackSource(current))&&(
              <p className="im-eq-yt-note" role="status">
                10-Band EQ applies to HTML5 audio decks only &mdash; {getTrackSource(current)==='spotify'?'Spotify':'YouTube'} uses the official embedded player.
              </p>
            )}
            <div className="im-eq-presets">
              {Object.entries(EQ_PRESETS).map(([presetKey,gains])=>(
                <button
                  type="button"
                  key={presetKey}
                  className={eqEnabled&&eqPresetName===presetKey?'is-active':''}
                  onClick={()=>{
                    setEqEnabled(true);
                    setEqPresetName(presetKey);
                    setEqBands([...gains]);
                  }}
                >
                  {presetKey}
                </button>
              ))}
            </div>
            <div className="im-eq-10band">
              {EQ_BAND_LABELS.map((label,idx)=>(
                <label key={label} className="im-eq-band-col">
                  <span className="im-eq-db">{eqBands[idx]>0?`+${eqBands[idx]}`:eqBands[idx]}</span>
                  <input
                    type="range"
                    min="-12"
                    max="12"
                    step="1"
                    aria-label={`${label} Hz gain`}
                    value={eqBands[idx]}
                    disabled={current&&['youtube','spotify'].includes(getTrackSource(current))}
                    onChange={e=>{
                      const val=Number(e.target.value);
                      setEqEnabled(true);
                      setEqPresetName('Custom');
                      setEqBands(prev=>prev.map((v,i)=>i===idx?val:v));
                    }}
                  />
                  <small>{label}</small>
                </label>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>}

      {dialog&&<div className="modal-backdrop" onClick={()=>setDialog(null)}>

        <div className="app-modal" onClick={e=>e.stopPropagation()}>

          <button className="modal-close" onClick={()=>setDialog(null)}><X size={18}/></button>

          {dialog.type==='diary'&&<>

            <h3>Music diary</h3>

            <p>Save a memory connected to the song you are listening to.</p>

            {current&&<p className="diary-current">Now playing: {current.title}</p>}

            <label>Mood

              <select value={diaryMood} onChange={e=>setDiaryMood(e.target.value)}>

                <option>Peaceful</option><option>Happy</option><option>Sad</option>

                <option>Nostalgic</option><option>Energetic</option><option>Romantic</option>

                <option>Focused</option>

              </select>

            </label>

            <textarea rows="4" value={diaryText}

              onChange={e=>setDiaryText(e.target.value)}

              placeholder="Write your music memory..."/>

            <div className="modal-buttons">

              <button onClick={()=>setDialog(null)}>Close</button>

              <button className="primary" onClick={saveDiary}>Save memory</button>

            </div>

            <div className="diary-list">

              <h4>Recent memories</h4>

              {diaryEntries.length?diaryEntries.map(item=><article key={item.id}>

                <b>{item.mood||'Memory'}</b>

                <small>{new Date(item.created_at).toLocaleString()}</small>

                <p>{item.entry}</p>

              </article>):<p>No memories saved yet.</p>}

            </div>

          </>}

          {dialog.type==='folder'&&<>
            <h3>Create folder</h3>
            <input autoFocus value={dialogText} onChange={e=>setDialogText(e.target.value)} placeholder="Folder name"/>
            <label className="folder-visibility-label">Folder visibility</label>
            <select
              value={dialog.isPublic?'public':'private'}
              onChange={e=>setDialog(current=>({...current,isPublic:e.target.value==='public'}))}
            >
              <option value="public">Public - anyone can access</option>
              <option value="private">Private - only me</option>
            </select>
            <div className="modal-buttons"><button onClick={()=>setDialog(null)}>Cancel</button><button className="primary" onClick={saveFolder}>Create</button></div>
          </>}

          {dialog.type==='renameFolder'&&<>
            <h3>Rename folder</h3>
            <p className="im-modal-sub">Update the name of "{dialog.folder?.name}". Songs inside this folder stay unchanged.</p>
            <input
              autoFocus
              value={dialogText}
              onChange={e=>{
                setDialogText(e.target.value);
                if(dialog.error)setDialog(d=>({...d,error:''}));
              }}
              onKeyDown={e=>{if(e.key==='Enter')saveFolderRename();}}
              placeholder="Folder name"
              maxLength={80}
            />
            {dialog.error&&<p className="im-modal-error" role="alert">{dialog.error}</p>}
            <div className="modal-buttons">
              <button type="button" onClick={()=>setDialog(null)}>Cancel</button>
              <button type="button" className="primary" onClick={saveFolderRename}><Pencil size={15}/> Save</button>
            </div>
          </>}

          {dialog.type==='playlistMenu'&&<>

            <h3>Playlist: {dialog.playlist.name}</h3>

            <button className="share-playlist-action" onClick={()=>preparePlaylistShare(dialog.playlist)}>

              <ListMusic size={16}/> Share playlist & QR code

            </button>

            <input value={dialogText} onChange={e=>setDialogText(e.target.value)} placeholder="Playlist name"/>

            <div className="modal-buttons"><button onClick={()=>setDialog(null)}>Cancel</button><button className="primary" onClick={savePlaylistRename}><Pencil size={15}/> Rename</button></div>

            <button className="danger-action" onClick={()=>deletePlaylist(dialog.playlist)}><Trash2 size={16}/> Delete playlist (songs stay safe)</button>

          </>}

          {dialog.type==='playlistShare'&&<>

            <h3>Share: {dialog.playlist.name}</h3>

            <p className="share-help">Scan this QR code to view the playlist details.</p>

            <div className="playlist-qr">

              <Suspense fallback={null}>
                <QRCodeSVG value={dialogText||"Isai Mazhai"} size={220} level="M" bgColor="#ffffff" fgColor="#111111" includeMargin={true}/>
              </Suspense>

            </div>

            <textarea className="share-playlist-text" rows="7" readOnly value={dialogText}/>

            <div className="modal-buttons">

              <button onClick={()=>setDialog({type:"playlistMenu",playlist:dialog.playlist})}>Back</button>

              <button className="primary" onClick={sharePlaylistContent}>Copy / Share</button>

            </div>

          </>}

          {dialog.type==='editSong'&&<>

            <h3>Edit song details</h3>

            <label>Title<input value={editTitle} onChange={e=>setEditTitle(e.target.value)}/></label>

            <label>Artist<input value={editArtist} onChange={e=>setEditArtist(e.target.value)} placeholder="Artist name"/></label>

            <label>Album<input value={editAlbum} onChange={e=>setEditAlbum(e.target.value)} placeholder="Album name"/></label>

            <label>Notes & memories<textarea rows="3" value={editNotes} onChange={e=>setEditNotes(e.target.value)} placeholder="Add a memory about this song..."/></label>

            <label>Lyrics<textarea rows="5" value={editLyrics} onChange={e=>setEditLyrics(e.target.value)} placeholder="Paste your lyrics here..."/></label>

            <div className="modal-buttons"><button onClick={()=>setDialog(null)}>Cancel</button><button className="primary" onClick={saveSongEdit}>Save details</button></div>

          </>}

          {dialog.type==='deleteSong'&&<>

            <h3>Move to Recently Deleted?</h3><p>{dialog.song.title} will be hidden from your library. You can restore it later.</p>

            <div className="modal-buttons"><button onClick={()=>setDialog(null)}>Cancel</button><button className="primary" onClick={()=>deleteSong(dialog.song)}>Move to Recently Deleted</button></div>

          </>}

          {dialog.type==='permanent'&&<>

            <h3>Delete song record permanently?</h3><p>This removes the database record. The audio file in cloud storage is deliberately kept.</p>

            <div className="modal-buttons"><button onClick={()=>setDialog(null)}>Cancel</button><button className="danger-action" onClick={()=>permanentlyDelete(dialog.song)}>Delete record</button></div>

          </>}

          {dialog.type==='confirmShare'&&<>
            <h3>Copy to Shared folder?</h3>
            <p className="im-modal-sub">These {dialog.ownedCount===1?'1 song':`${dialog.ownedCount} songs`} will be visible to other users of the app.</p>
            {dialog.skipped>0&&<p className="im-shared-disabled-note">{dialog.skipped} selected song(s) were uploaded by others and will be skipped.</p>}
            <div className="modal-buttons">
              <button type="button" onClick={()=>setDialog(null)}>Cancel</button>
              <button type="button" className="primary" onClick={()=>{const ids=dialog.ids;setDialog(null);executeShareSongs(ids,true);}}>Share</button>
            </div>
          </>}

          {dialog.type==='confirmBulkDelete'&&<>
            <h3>Move {dialog.count===1?'1 song':`${dialog.count} songs`} to trash?</h3>
            <p className="im-modal-sub">You can restore deleted songs anytime from Recently Deleted (or tap Undo for 6 seconds).</p>
            {dialog.skipped>0&&<p className="im-shared-disabled-note">{dialog.skipped} selected song(s) belong to other users and will be skipped.</p>}
            <div className="modal-buttons">
              <button type="button" onClick={()=>setDialog(null)}>Cancel</button>
              <button type="button" className="danger-action" onClick={()=>{const ids=dialog.ids;const sk=dialog.skipped||0;setDialog(null);executeBulkDelete(ids,sk);}}>Delete {dialog.count===1?'song':`${dialog.count} songs`}</button>
            </div>
          </>}

          {dialog.type==='shortcuts'&&<>

            <h3>Keyboard Shortcuts</h3>
            <p className="im-modal-sub">Shortcuts automatically pause while typing inside search boxes or forms.</p>
            <div className="im-shortcuts-grid">
              <div><kbd>Space</kbd><span>Play / Pause current track</span></div>
              <div><kbd>←</kbd> / <kbd>→</kbd><span>Seek backward / forward 5s</span></div>
              <div><kbd>↑</kbd> / <kbd>↓</kbd><span>Volume up / down</span></div>
              <div><kbd>Ctrl</kbd> + <kbd>←</kbd> / <kbd>→</kbd><span>Previous / Next track</span></div>
              <div><kbd>Ctrl</kbd> + <kbd>K</kbd> or <kbd>/</kbd><span>Open Command Palette</span></div>
              <div><kbd>Q</kbd> or <kbd>Ctrl</kbd> + <kbd>Q</kbd><span>Toggle Up Next Queue</span></div>
              <div><kbd>L</kbd><span>Like / Unlike current song</span></div>
              <div><kbd>M</kbd><span>Mute / Unmute audio</span></div>
              <div><kbd>?</kbd><span>Show / hide this cheat sheet</span></div>
              <div><kbd>Esc</kbd><span>Close modal, drawer, or Now Playing</span></div>
            </div>
            <div className="modal-buttons">
              <button type="button" className="primary" onClick={()=>setDialog(null)}>Got it</button>
            </div>

          </>}

        </div>

      </div>}

      {bulkPicker&&(()=>{
        const mode=bulkPicker.mode;
        const picked=Array.isArray(bulkPicker.songs)?bulkPicker.songs:[];
        const q=bulkPickerSearch.trim().toLowerCase();
        const isPlaylist=mode==='playlist';
        const isCopy=mode==='copyFolder';
        const title=isPlaylist?'Add to playlist':(isCopy?'Copy to folder':'Move to folder');
        const items=isPlaylist
          ? playlists.filter(pl=>!q||String(pl.name||'').toLowerCase().includes(q))
          : [
              {id:null,name:'My Library (No folder)',count:songs.filter(s=>!s.deleted_at&&!s.folder_id).length},
              ...folders.map(f=>({id:f.id,name:f.name,count:songs.filter(s=>!s.deleted_at&&s.folder_id===f.id).length}))
            ].filter(f=>!q||String(f.name||'').toLowerCase().includes(q));

        async function handleCreateAndApply(e){
          e.preventDefault();
          const name=bulkPickerNewName.trim();
          if(!name||!session?.user?.id||!supabase)return;
          setBulkPickerNewName('');
          if(isPlaylist){
            const {data,error}=await supabase.from('playlists').insert({user_id:session.user.id,name,song_ids:[]}).select().single();
            if(error){setNotice(error.message);return;}
            if(data){
              setPlaylists(prev=>[data,...prev]);
              await bulkAddSelectedToPlaylist(data,picked);
            }
          }else{
            const {data,error}=await supabase.from('folders').insert({user_id:session.user.id,name,is_public:false}).select().single();
            if(error){setNotice(error.message);return;}
            if(data){
              setFolders(prev=>[...prev,data]);
              if(isCopy){
                await bulkCopySongsToFolder(picked,data.id,data.name||name);
              }else{
                await bulkMoveIds(picked.filter(s=>isOwnedSong(s)).map(s=>s.id),data.id,data.name||name);
              }
            }
          }
        }

        return (
          <div className="im-addto-backdrop" onClick={()=>setBulkPicker(null)}>
            <div className="im-addto" role="dialog" aria-modal="true" aria-label={title} onClick={e=>e.stopPropagation()}>
              <div className="im-addto-head">
                <div>
                  <b>{title}</b>
                  <small>{picked.length} {picked.length===1?'song':'songs'} selected{isCopy?' · references shared storage (no duplicate upload)':''}</small>
                </div>
                <button type="button" onClick={()=>setBulkPicker(null)}>Cancel</button>
              </div>
              <input
                className="im-addto-search"
                type="search"
                placeholder={isPlaylist?'Filter playlists...':'Filter folders...'}
                value={bulkPickerSearch}
                onChange={e=>setBulkPickerSearch(e.target.value)}
              />
              <form className="im-addto-create" onSubmit={handleCreateAndApply}>
                <input
                  type="text"
                  placeholder={isPlaylist?'New playlist name...':'New folder name...'}
                  value={bulkPickerNewName}
                  onChange={e=>setBulkPickerNewName(e.target.value)}
                />
                <button type="submit" disabled={!bulkPickerNewName.trim()}>
                  <Plus size={14}/> {isPlaylist?'Create & Add':(isCopy?'Create & Copy':'Create & Move')}
                </button>
              </form>
              <div className="im-addto-list">
                {items.length===0&&<p className="im-modal-sub" style={{padding:'12px 8px'}}>No matching {isPlaylist?'playlists':'folders'} found.</p>}
                {items.map(it=>{
                  const itemCount=isPlaylist?((it.song_ids?.length||0)+(it.shared_song_ids?.length||0)):(it.count||0);
                  return (
                    <button
                      type="button"
                      key={it.id||'root'}
                      className="im-addto-row"
                      onClick={()=>{
                        if(isPlaylist)bulkAddSelectedToPlaylist(it,picked);
                        else if(isCopy)bulkCopySongsToFolder(picked,it.id,it.name);
                        else bulkMoveIds(picked.filter(s=>isOwnedSong(s)).map(s=>s.id),it.id,it.name);
                      }}
                    >
                      <span className="im-addto-ico">{isPlaylist?<ListPlus size={18}/>:<Folder size={18}/>}</span>
                      <span className="im-addto-text">
                        <b>{it.name}</b>
                        <small>{itemCount} {itemCount===1?'song':'songs'}</small>
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        );
      })()}

      {bulkMoreOpen&&(()=>{
        const picked=getSelectedVisibleSongs();
        const owned=picked.filter(s=>isOwnedSong(s));
        const hasSharedOwned=owned.some(s=>s.is_shared);
        const inUserFolder=folder&&!['all','fav','recent','top','trash','shared','global'].includes(folder);
        return (
          <div className="im-addto-backdrop" onClick={()=>setBulkMoreOpen(false)}>
            <div className="im-addto" role="dialog" aria-modal="true" aria-label="More bulk actions" onClick={e=>e.stopPropagation()}>
              <div className="im-addto-head">
                <div>
                  <b>More actions</b>
                  <small>{picked.length} selected</small>
                </div>
                <button type="button" onClick={()=>setBulkMoreOpen(false)}>Done</button>
              </div>
              <div className="im-addto-list">
                <button type="button" className="im-addto-row" onClick={bulkPlaySelected}>
                  <span className="im-addto-ico"><Play size={18}/></span>
                  <span className="im-addto-text"><b>Play selected</b><small>Replace Up Next with selection</small></span>
                </button>
                {inUserFolder&&owned.length>0&&(
                  <button type="button" className="im-addto-row" onClick={()=>{setBulkMoreOpen(false);bulkMoveIds(owned.map(s=>s.id),null,'My Library');}}>
                    <span className="im-addto-ico"><FolderMinus size={18}/></span>
                    <span className="im-addto-text"><b>Remove from folder</b><small>Keep in My Library root</small></span>
                  </button>
                )}
                {activePlaylist&&(
                  <button type="button" className="im-addto-row" onClick={bulkRemoveFromActivePlaylist}>
                    <span className="im-addto-ico"><Trash2 size={18}/></span>
                    <span className="im-addto-text"><b>Remove from "{activePlaylist.name}"</b><small>Keep audio files in your library</small></span>
                  </button>
                )}
                {hasSharedOwned&&sharingSupported&&(
                  <button type="button" className="im-addto-row" onClick={()=>{setBulkMoreOpen(false);requestShareSongs(owned.filter(s=>s.is_shared).map(s=>s.id),false);}}>
                    <span className="im-addto-ico"><Lock size={18}/></span>
                    <span className="im-addto-text"><b>Remove from shared</b><small>Make selected shared tracks private</small></span>
                  </button>
                )}
                <button type="button" className="im-addto-row" onClick={bulkDownloadSelected}>
                  <span className="im-addto-ico"><Download size={18}/></span>
                  <span className="im-addto-text"><b>Download tracks</b><small>Save copies to this device</small></span>
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      <PlayerErrorBoundary onReset={()=>setNowPlayingOpen(false)}>
        <LazyErrorBoundary>
          <Suspense fallback={null}>
            {nowPlayingOpen&&<NowPlayingOverlay
            open={nowPlayingOpen}
            onClose={()=>setNowPlayingOpen(false)}
            current={current}
            source={current?getTrackSource(current):'personal'}
            sourceLabel={current?getSourceBadgeLabel(current):'Library'}
            palette={artPalette}
            dynamicBgEnabled={prefs.dynamicBgEnabled}
            playing={playing}
            duration={duration}
          bufferedPercent={bufferedPercent}
          volume={volume}
          muted={muted}
          shuffle={shuffle}
          repeatMode={repeatMode}
          queueCount={smartQueue.length}
          smartQueue={smartQueue}
          songs={songs}
          getTrackSource={getTrackSource}
          getSourceBadgeLabel={getSourceBadgeLabel}
          analyserNode={analyserNodeRef.current}
          showLyricsByDefault={prefs.showLyricsByDefault}
          onTogglePlay={togglePlayPause}
          onPrev={()=>playStep(-1)}
          onNext={()=>playStep(1)}
          onSeek={seekUnified}
          onVolumeChange={v=>{setVolume(v);setMuted(false)}}
          onToggleMute={()=>setMuted(v=>!v)}
          onToggleShuffle={()=>{preloadedRef.current=null;setShuffle(v=>!v)}}
          onCycleRepeat={()=>setRepeatMode(v=>v==='off'?'all':v==='all'?'one':'off')}
          onToggleFav={toggleFav}
          onAddToQueue={s=>{addToQueue(s);setNotice(`Added to queue: ${s.title||s.filename}`)}}
          onAddToPlaylist={s=>openAddTo(s,'playlist')}
          onPlayQueueItem={(s,idx)=>{
            setSmartQueue(items=>items.filter((_,n)=>n!==idx));
            preloadedRef.current=null;
            playSong(s);
          }}
          onMoveQueueItem={moveQueueItem}
          onRemoveQueueItem={removeFromQueue}
          onClearQueue={clearQueue}
          onShuffleQueue={shuffleQueue}
          onEditLyrics={s=>{setNowPlayingOpen(false);openSongEdit(s)}}
          onOpenYouTubeVideo={()=>{setNowPlayingOpen(false);setYoutubeDisplayMode('video')}}
          onOpenContextMenu={openContextMenu}
        />}
          </Suspense>
        </LazyErrorBoundary>
      </PlayerErrorBoundary>

      {contextMenu&&(
        <>
        <div className="im-ctx-backdrop" onClick={e=>{e.stopPropagation();closeContextMenu(false)}} aria-hidden="true"/>
        <div
          className="im-context-menu"
          role="menu"
          style={{left:contextMenu.x,top:contextMenu.y}}
          onClick={e=>e.stopPropagation()}
        >
          {contextMenu.type==='song'&&(()=>{
            const s=contextMenu.target;
            const src=getTrackSource(s);
            const isPersonal=src==='personal';
            const isOwned=isOwnedSong(s);
            const canPlaylist=src==='personal'||src==='global';
            const canFav=src==='personal'||src==='global';
            const faved=isSongFavouritedByUser(s,sharedFavIds);
            const isCurrent=current?.id===s.id;
            return <>
              <div className="im-ctx-head">
                <span className={`im-source-pill is-${src}`}>{getSourceBadgeLabel(s)}</span>
                <b>{s.title||s.filename}</b>
              </div>
              <button type="button" role="menuitem" onClick={()=>{closeContextMenu();if(isCurrent){togglePlayPause();}else{playSong(s);}}}>
                {isCurrent&&playing?'Pause':'Play'}
              </button>
              <button type="button" role="menuitem" onClick={()=>{closeContextMenu();playNextInQueue(s);setNotice(`Playing next: ${s.title||s.filename}`)}}>
                Play Next
              </button>
              <button type="button" role="menuitem" onClick={()=>{closeContextMenu();addToQueue(s);setNotice(`Added to queue: ${s.title||s.filename}`)}}>
                Add to Queue
              </button>
              {canPlaylist&&<button type="button" role="menuitem" onClick={()=>{closeContextMenu();openAddTo(s,'playlist')}}>
                Add to Playlist
              </button>}
              {canFav&&<button type="button" role="menuitem" onClick={()=>{closeContextMenu();toggleFav(s)}}>
                {faved?'Remove from Favourites':'Add to Favourites'}
              </button>}
              {s.artist&&<button type="button" role="menuitem" onClick={()=>{closeContextMenu();setSearchSeedQuery(s.artist);navigatePage('search')}}>
                View Artist "{s.artist}"
              </button>}
              {isPersonal&&isOwned&&<button type="button" role="menuitem" onClick={()=>{closeContextMenu();openAddTo(s,'folder')}}>
                Move to Folder
              </button>}
              {isPersonal&&isOwned&&s.storage_path&&<button type="button" role="menuitem" onClick={()=>{closeContextMenu();openBulkPicker('copyFolder',[s])}}>
                Copy to folder
              </button>}
              {isPersonal&&!isOwned&&s.storage_path&&<button type="button" role="menuitem" onClick={()=>{closeContextMenu();openBulkPicker('copyFolder',[s])}}>
                Copy to my library
              </button>}
              {isPersonal&&isOwned&&<button
                type="button"
                role="menuitem"
                className={!sharingSupported?'is-disabled':''}
                aria-disabled={!sharingSupported}
                title={!sharingSupported?"Sharing isn't set up yet":undefined}
                onClick={()=>{
                  closeContextMenu();
                  if(!sharingSupported){
                    setNotice("Sharing isn't set up yet.");
                    return;
                  }
                  requestShareSongs([s.id],!s.is_shared);
                }}
              >
                {s.is_shared?'Remove from shared':(!sharingSupported?"Copy to Shared folder (not set up)":'Copy to Shared folder')}
              </button>}
              {isPersonal&&isOwned&&<button type="button" role="menuitem" onClick={()=>{closeContextMenu();openSongEdit(s)}}>
                Edit Details &amp; Lyrics
              </button>}
              {isPersonal&&<button type="button" role="menuitem" onClick={()=>{closeContextMenu();cacheSongForOffline(s)}}>
                {offlineIds.includes(s.id)?'Cached Offline':'Save Offline'}
              </button>}
              {(src==='personal'||src==='global')&&<button type="button" role="menuitem" onClick={()=>{closeContextMenu();downloadSongFile(s)}}>
                Download Track
              </button>}
              {isPersonal&&isOwned&&!s.deleted_at&&<button type="button" role="menuitem" className="is-danger" onClick={()=>{closeContextMenu();deleteSong(s)}}>
                Move to Recently Deleted
              </button>}
            </>;
          })()}

          {contextMenu.type==='playlist'&&(()=>{
            const p=contextMenu.target;
            return <>
              <div className="im-ctx-head">
                <span className="im-source-pill is-personal">Playlist</span>
                <b>{p.name}</b>
              </div>
              <button type="button" role="menuitem" onClick={()=>{closeContextMenu();playPlaylist(p)}}>Play Playlist</button>
              <button type="button" role="menuitem" onClick={()=>{closeContextMenu();queuePlaylist(p)}}>Add to Queue</button>
              <button type="button" role="menuitem" onClick={()=>{closeContextMenu();navigateLibraryFolder(`playlist:${p.id}`)}}>Open Playlist</button>
              <button type="button" role="menuitem" onClick={()=>{closeContextMenu();setDialog({type:'playlistMenu',playlist:p});setDialogText(p.name)}}>Rename / Share</button>
              <button type="button" role="menuitem" onClick={()=>{closeContextMenu();preparePlaylistShare(p)}}>QR Share Code</button>
              <button type="button" role="menuitem" className="is-danger" onClick={()=>{
                closeContextMenu();
                if(window.confirm(`Delete playlist "${p.name}"? Songs remain safe in your library.`))deletePlaylist(p);
              }}>Delete Playlist</button>
            </>;
          })()}

          {contextMenu.type==='folder'&&(()=>{
            const f=contextMenu.target;
            const owns=!f.user_id||f.user_id===session?.user?.id;
            return <>
              <div className="im-ctx-head">
                <span className="im-source-pill is-personal">Folder</span>
                <b>{f.name}</b>
              </div>
              <button type="button" role="menuitem" onClick={()=>{closeContextMenu();navigateLibraryFolder(`folder:${f.id}`)}}>Open Folder</button>
              {owns&&<button type="button" role="menuitem" onClick={()=>{closeContextMenu();openFolderRename(f)}}>Rename Folder</button>}
              {session?.user?.id===f.user_id&&<button type="button" role="menuitem" className="is-danger" onClick={()=>{
                closeContextMenu();
                if(window.confirm(`Delete folder "${f.name}"? Songs remain safe in your library.`))deleteFolderById(f.id);
              }}>Delete Folder</button>}
            </>;
          })()}

          {contextMenu.type==='queue'&&(()=>{
            const {item,index}=contextMenu.target;
            const src=getTrackSource(item);
            return <>
              <div className="im-ctx-head">
                <span className={`im-source-pill is-${src}`}>{getSourceBadgeLabel(item)}</span>
                <b>{item.title||item.filename}</b>
              </div>
              <button type="button" role="menuitem" onClick={()=>{
                closeContextMenu();
                setSmartQueue(items=>items.filter((_,n)=>n!==index));
                preloadedRef.current=null;
                playSong(item);
              }}>Play Now</button>
              {index>0&&<button type="button" role="menuitem" onClick={()=>{closeContextMenu();moveQueueItem(index,0)}}>Move to Top</button>}
              {index>0&&<button type="button" role="menuitem" onClick={()=>{closeContextMenu();moveQueueItem(index,index-1)}}>Move Up</button>}
              {index<smartQueue.length-1&&<button type="button" role="menuitem" onClick={()=>{closeContextMenu();moveQueueItem(index,index+1)}}>Move Down</button>}
              <button type="button" role="menuitem" className="is-danger" onClick={()=>{closeContextMenu();removeFromQueue(index)}}>Remove from Queue</button>
            </>;
          })()}
        </div>
        </>
      )}

      {toasts.length>0&&(
        <div className="im-toast-stack" aria-live="polite" aria-atomic="false">
          {toasts.map(t=>(
            <div
              key={t.id}
              className={`im-toast is-${t.variant||'info'}`}
              role="status"
              onTouchStart={e=>{
                const pt=e.touches?.[0];
                if(pt)toastSwipeRef.current[t.id]={x:pt.clientX,cur:0};
              }}
              onTouchMove={e=>{
                const st=toastSwipeRef.current[t.id];
                const pt=e.touches?.[0];
                if(!st||!pt)return;
                st.cur=Math.max(0,pt.clientX-st.x);
                e.currentTarget.style.transform=`translate3d(${st.cur}px,0,0)`;
                e.currentTarget.style.opacity=String(Math.max(0.2,1-st.cur/160));
              }}
              onTouchEnd={e=>{
                const st=toastSwipeRef.current[t.id];
                delete toastSwipeRef.current[t.id];
                if(st&&st.cur>72)dismissToast(t.id);
                else{
                  e.currentTarget.style.transform='';
                  e.currentTarget.style.opacity='';
                }
              }}
            >
              <span className="im-toast-icon" aria-hidden="true">
                {t.variant==='success'?<CheckCircle2 size={16}/>:t.variant==='error'?<AlertCircle size={16}/>:<Info size={16}/>}
              </span>
              <span className="im-toast-msg">{t.message}</span>
              {typeof t.onUndo==='function'&&(
                <button
                  type="button"
                  className="im-toast-undo"
                  onClick={()=>{
                    const fn=t.onUndo;
                    dismissToast(t.id);
                    fn();
                  }}
                >
                  {t.undoLabel||'Undo'}
                </button>
              )}
              <button type="button" className="im-toast-close" aria-label="Dismiss notification" onClick={()=>dismissToast(t.id)}><X size={14}/></button>
              <span className="im-toast-progress" style={{'--toast-ttl':`${t.ttl||4200}ms`}} aria-hidden="true"/>
            </div>
          ))}
        </div>
      )}

      {(()=>{
        const mobIdx=onlineMusicOpen?3:(activePage==='search'?1:(activePage==='library'?2:(activePage==='profile'||activePage==='stats'?4:0)));
        return (
          <nav className="im-mobile-nav" aria-label="Mobile navigation" style={{'--mob-idx':mobIdx}}>
            <span className="im-mobile-blob" aria-hidden="true"/>
            <button type="button" className={!onlineMusicOpen&&activePage==='home'?'is-active':''} onClick={()=>{setOnlineMusicOpen(false);navigatePage('home')}}>
              <Home size={18}/><span>Home</span>
            </button>
            <button type="button" className={!onlineMusicOpen&&activePage==='search'?'is-active':''} onClick={()=>{setOnlineMusicOpen(false);navigatePage('search')}}>
              <Search size={18}/><span>Search</span>
            </button>
            <button type="button" className={!onlineMusicOpen&&activePage==='library'?'is-active':''} onClick={()=>{setOnlineMusicOpen(false);navigatePage('library')}}>
              <Music2 size={18}/><span>Library</span>
            </button>
            <button type="button" className={onlineMusicOpen?'is-active':''} onClick={()=>setOnlineMusicOpen(true)}>
              <Compass size={18}/><span>Online</span>
            </button>
            <button type="button" className={!onlineMusicOpen&&(activePage==='profile'||activePage==='stats')?'is-active':''} onClick={()=>{setOnlineMusicOpen(false);navigatePage('profile')}}>
              <User size={18}/><span>More</span>
            </button>
          </nav>
        );
      })()}

    </div>

  );

}

loadSitewideAds();

if(typeof window!=='undefined'){
  window.__imBooted=true;
}

createRoot(document.getElementById('root')).render(
  <RootErrorBoundary>
    <App/>
  </RootErrorBoundary>
);

if(typeof window!=='undefined'){
  window.addEventListener('vite:preloadError',event=>{
    try{
      if(!sessionStorage.getItem('im-preload-retried')){
        sessionStorage.setItem('im-preload-retried','1');
        event.preventDefault();
        if(typeof window.__imClearAndReload==='function'){
          window.__imClearAndReload();
        }else{
          window.location.reload();
        }
      }
    }catch{}
  });
}

if('serviceWorker' in navigator && import.meta.env.PROD){

  window.addEventListener('load',()=>navigator.serviceWorker.register('/sw.js').catch(()=>{}));

}

