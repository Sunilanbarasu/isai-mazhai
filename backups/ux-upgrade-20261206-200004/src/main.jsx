import React, {useEffect, useMemo, useRef, useState} from 'react';
import {createRoot} from 'react-dom/client';
import {createClient} from '@supabase/supabase-js';
import { Unzip, UnzipInflate } from 'fflate';
import { QRCodeSVG } from 'qrcode.react';
import {
  Cloud, CloudUpload, Heart, LogOut, Music2, Pause, Play, Plus,
  Search, SkipBack, SkipForward, Trash2, Upload, X, Pencil,
  RotateCcw, MoreHorizontal, ListMusic, Clock, ArrowUpDown,
  FileEdit, Trash, Shuffle, Repeat, Repeat1, ChevronUp, ChevronDown,
  Volume2, VolumeX, Download
} from 'lucide-react';
import './style.css';
import JamRooms from './JamRooms.jsx';
import OnlineMusic from './OnlineMusic.jsx';

const env = import.meta.env;
const supabase = env.VITE_SUPABASE_URL && env.VITE_SUPABASE_ANON_KEY
  ? createClient(env.VITE_SUPABASE_URL, env.VITE_SUPABASE_ANON_KEY, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, storage: window.localStorage } })
  : null;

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
  if (item.source === 'audius' || item.audiusId || item._source === 'Audius' || String(item.id || '').startsWith('online-audius-')) {
    return 'audius';
  }
  if (item.source === 'global' || item._isPublic) {
    return 'global';
  }
  return 'personal';
}

function normalizeQueueItem(item) {
  if (!item) return null;
  const source = getTrackSource(item);
  return {
    ...item,
    id: item.id || `${source}-${item.youtubeId || item.audiusId || crypto.randomUUID()}`,
    source,
    title: item.title || item.filename || 'Untitled track',
    artist: item.artist || (source === 'youtube' ? 'YouTube' : source === 'audius' ? 'Audius artist' : ''),
    artwork: item.artwork || '',
    _isOnline: source === 'youtube' || source === 'audius' || !!item._isOnline,
    _isPublic: source === 'global' || !!item._isPublic,
    _source: item._source || (source === 'youtube' ? (item.isPlaylist ? 'YouTube Playlist' : 'YouTube') : source === 'audius' ? 'Audius' : source === 'global' ? 'Global' : 'Library')
  };
}

function getSourceBadgeLabel(item) {
  const source = getTrackSource(item);
  if (source === 'youtube') return item?.isPlaylist ? 'YouTube Playlist' : 'YouTube';
  if (source === 'audius') return 'Audius';
  if (source === 'global') return 'Global';
  return 'Library';
}

function App(){

  const [session,setSession]=useState(null);

  const [jamOpen,setJamOpen]=useState(false);

  const [onlineMusicOpen,setOnlineMusicOpen]=useState(false);

  const [email,setEmail]=useState('');

  const [password,setPassword]=useState('');

  const [authMode,setAuthMode]=useState('signin');

  const [notice,setNotice]=useState('');

  const [songs,setSongs]=useState([]);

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

  useEffect(()=>{
    const reload=async()=>{
      if(!supabase)return;
      const {data,error}=await supabase.from('songs').select('*').order('created_at',{ascending:false});
      if(!error&&data)setSongs(data);
    };
    window.addEventListener('im-songs-changed',reload);
    return ()=>window.removeEventListener('im-songs-changed',reload);
  },[]);

  const [guestFolder,setGuestFolder]=useState('');

  const [guestPlayId,setGuestPlayId]=useState('');

  const [guestPlaying,setGuestPlaying]=useState(false);

  const [guestTime,setGuestTime]=useState(0);

  const [guestDur,setGuestDur]=useState(0);

  const guestAudioRef=useRef(null);

  const [folder,setFolder]=useState('all');

  const [search,setSearch]=useState('');

  const [sort,setSort]=useState('newest');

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

  const [currentTime,setCurrentTime]=useState(0);

  const [duration,setDuration]=useState(0);

  const [volume,setVolume]=useState(0.8);

  const [muted,setMuted]=useState(false);

  const [speed,setSpeed]=useState(1);

  const [eqEnabled,setEqEnabled]=useState(false);

  const [eqOpen,setEqOpen]=useState(false);

  const [settingsOpen,setSettingsOpen]=useState(false);

  const [eqBass,setEqBass]=useState(0);

  const [eqMid,setEqMid]=useState(0);

  const [eqTreble,setEqTreble]=useState(0);

  const audioContextRef=useRef(null);

  const eqNodesRef=useRef(null);

  const [abA,setAbA]=useState(null);

  const [abB,setAbB]=useState(null);

  const [sleepMinutes,setSleepMinutes]=useState(0);

  const [selectedSongIds,setSelectedSongIds]=useState([]);

  const [selectionMode,setSelectionMode]=useState(false);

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

  const [transitionMode,setTransitionMode]=useState('crossfade');

  const [crossfadeSeconds,setCrossfadeSeconds]=useState(4);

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
    if(sleepTimerRef.current)clearTimeout(sleepTimerRef.current);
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

    supabase.auth.getSession().then(({data})=>setSession(data.session));

    const {data:{subscription}}=supabase.auth.onAuthStateChange((_e,s)=>setSession(s));

    return ()=>subscription.unsubscribe();

  },[]);

  useEffect(()=>{

    if(session)loadLibrary();

    else{setSongs([]);setFolders([]);setPlaylists([])}

  },[session]);

  async function loadLibrary(){

    setBusy(true);

    const [s,f,p]=await Promise.all([

      supabase.from('songs').select('*').order('created_at',{ascending:false}),

      supabase.from('folders').select('*').order('name'),

      supabase.from('playlists').select('*').order('created_at',{ascending:false})

    ]);

    if(s.error||f.error||p.error)setNotice((s.error||f.error||p.error).message);

    else{

      setSongs(s.data||[]);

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

  async function uploadFiles(fileList,destinationFolderId=null){

    if(!session)return;

    const files=Array.from(fileList||[]).filter(f=>audioTypes.has(extOf(f.name)));

    if(!files.length){

      setNotice('No supported audio files found.');

      return;

    }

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

          try{

            const digest=await crypto.subtle.digest(

              'SHA-256',

              await files[i].arrayBuffer()

            );

            hashes[i]=Array.from(new Uint8Array(digest))

              .map(b=>b.toString(16).padStart(2,'0'))

              .join('');

          }catch(e){

            console.warn('Hash failed:',files[i].name,e);

          }

        }

      }

      await Promise.all(

        Array.from({length:Math.min(4,files.length)},()=>hashWorker())

      );

      console.log("[Import] SHA-256 hashing:", ((performance.now()-hashStartedAt)/1000).toFixed(2), "seconds");

      // Detect duplicates before starting uploads.

      const batchHashes=new Set();

      const batchNames=new Set();

      const candidates=[];

      files.forEach((file,i)=>{

        const hash=hashes[i];

        const nameKey=`${file.name.trim().toLowerCase()}:${file.size}`;

        const legacyFingerprint=`${file.name}:${file.size}:${file.lastModified}`;

        const duplicate=(hash && existingFingerprints.has(`sha256:${hash}`)) ||

          existingFingerprints.has(legacyFingerprint) ||

          existingNameSizes.has(nameKey) ||

          (hash && batchHashes.has(hash)) ||

          batchNames.has(nameKey);

        if(duplicate){

          const saveBoth=window.confirm(

            `"${file.name}" may already exist in your library.\n\nOK = Save both copies\nCancel = Keep existing copy only`

          );

          if(!saveBoth){

            duplicates++;

            return;

          }

        }

        if(hash)batchHashes.add(hash);

        batchNames.add(nameKey);

        candidates.push({file,hash,legacyFingerprint});

      });

      // Upload and insert songs concurrently.

      const uploadStartedAt = performance.now();

      let uploadIndex=0;

      let completed=0;

      async function uploadWorker(){

        while(true){

          const i=uploadIndex++;

          if(i>=candidates.length)return;

          const {file,hash,legacyFingerprint}=candidates[i];

          const id=crypto.randomUUID();

          const path=`${session.user.id}/${id}-${file.name.replace(/[^\w.() -]/g,'_')}`;

          let storagePath=path;

          let cloudinaryUpload=false;

          try{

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

            }else{

              const row={

                id,

                user_id:session.user.id,

                title:titleOf(file.name),

                artist:null,

                album:null,

                filename:file.name,

                duration:0,

                folder_id:destinationFolderId||null,

                storage_path:storagePath,

                fingerprint:hash?`sha256:${hash}`:legacyFingerprint,

                favorite:false,

                play_count:0

              };

              const databaseStartedAt = performance.now();

              const ins=await supabase.from('songs').insert(row);

              console.log("[Import] Database insert:", file.name, ((performance.now()-databaseStartedAt)/1000).toFixed(2), "seconds");

              if(ins.error){

                console.error("[Import] DATABASE ERROR:", file.name, ins.error);

                if(!cloudinaryUpload){

                  await supabase.storage.from('music').remove([path]);

                }

                failed++;

              }else{

                ok++;

              }

            }

          }catch(error){

            console.error('Song upload failed:',file.name,error);

            failed++;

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

  function stopAudioDecks(clearUrl=false){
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
      setCurrentTime(0);
      setDuration(0);
    }
  }

  function stopAllPlayback(clearCurrent=true){
    playSessionIdRef.current+=1;
    stopYouTube(false);
    stopAudioDecks(true);
    if(clearCurrent){
      setCurrent(null);
      setPlaying(false);
      setCurrentTime(0);
      setDuration(0);
    }
  }

  async function getSongPlaybackUrl(song){
    const storedPath=String(song?.storage_path||'');
    if(!navigator.onLine && song?.id && getTrackSource(song)==='personal'){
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
    stopAudioDecks(true);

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
    setCurrentTime(0);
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
                  if(Number.isFinite(t))setCurrentTime(t);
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
              ?'The video owner disabled embedded playback for this track.'
              :code===100
                ?'This YouTube track is unavailable or removed.'
                :'YouTube playback failed. Try another track.';
            setNotice(reason);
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

  async function playSong(rawSong){
    if(!rawSong)return;
    const song=normalizeQueueItem(rawSong);

    if(currentRef.current?.id===song.id && getTrackSource(song)!=='youtube'){
      const activeAudio=audio.current;
      if(activeAudio && activeAudio.src && !activeAudio.ended && activeAudio.currentTime>0){
        if(activeAudio.paused){
          stopYouTube(false);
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
    const sid=++playSessionIdRef.current;

    if(getTrackSource(song)==='youtube'){
      await startYouTubePlayback(song,sid);
      return;
    }

    stopYouTube(false);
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
    setCurrentTime(0);
    setDuration(Number(song.duration)||0);

    recordPlayHistory(song);

    if(getTrackSource(song)==='personal' && supabase){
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
    if(getTrackSource(currentRef.current)==='youtube'){
      const yt=ytPlayerRef.current;
      if(!yt)return;
      try{
        if(playing)yt.pauseVideo();
        else{
          stopAudioDecks(false);
          yt.playVideo();
        }
      }catch{}
      return;
    }
    if(playing){
      audio.current?.pause();
      setPlaying(false);
    }else{
      stopYouTube(false);
      audio.current?.play().catch(()=>{
        setPlaying(false);
        setNotice('Could not resume playback.');
      });
      setPlaying(true);
    }
  }

  function seekUnified(time){
    setCurrentTime(time);
    if(getTrackSource(currentRef.current)==='youtube'){
      try{ytPlayerRef.current?.seekTo?.(time,true)}catch{}
    }else if(audio.current){
      audio.current.currentTime=time;
    }
  }

  function playNextInQueue(rawItem){
    const item=normalizeQueueItem(rawItem);
    if(!item)return;
    preloadedRef.current=null;
    setSmartQueue(items=>[item,...items.filter(x=>x.id!==item.id)]);
  }

  function addToQueue(rawItem){
    const item=normalizeQueueItem(rawItem);
    if(!item)return;
    preloadedRef.current=null;
    setSmartQueue(items=>items.some(x=>x.id===item.id)?items:[...items,item]);
  }

  function removeFromQueue(index){
    preloadedRef.current=null;
    setSmartQueue(items=>items.filter((_,i)=>i!==index));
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
  }

  function clearQueue(){
    preloadedRef.current=null;
    setSmartQueue([]);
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

  function getSimilarSongs(){

    if(!current)return [];

    const words=value=>String(value||'').toLowerCase()

      .replace(/[^a-z0-9 ]/g,' ').split(/\\s+/).filter(word=>word.length>2);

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

  }

  function startSmartMix(){

    const ranked=current

      ? getSimilarSongs()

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

  function formatTime(value){

    if(!Number.isFinite(value)) return '0:00';

    const mins=Math.floor(value/60);

    const secs=Math.floor(value%60);

    return `${mins}:${String(secs).padStart(2,'0')}`;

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

    const list=visibleRef.current;
    const active=currentRef.current;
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
    if(preloadingRef.current || preloadedRef.current || transitionRef.current)return;
    if(transitionMode==='off' || (abA!==null && abB!==null))return;
    if(getTrackSource(currentRef.current)==='youtube')return;

    const song=getNextTransitionSong();
    if(!song || getTrackSource(song)==='youtube')return;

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
    if(getTrackSource(next.song)==='youtube')return;

    const target=next.deck===0?audioA.current:audioB.current;
    const old=audio.current;
    if(!target || !old || target.readyState<2)return;

    transitionRef.current=true;
    target.currentTime=0;
    target.volume=durationMs>0?0:(mutedRef.current?0:volumeRef.current);
    target.playbackRate=speedRef.current;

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
    setCurrentTime(0);
    setDuration(target.duration||0);
    setPlaying(true);

    recordPlayHistory(next.song);

    if(getTrackSource(next.song)==='personal' && supabase){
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
    const masterVolume=mutedRef.current?0:volumeRef.current;

    if(durationMs<=0){
      old.pause();
      old.currentTime=0;
      old.volume=masterVolume;
      target.volume=masterVolume;
      transitionRef.current=false;
      return;
    }

    const started=performance.now();
    const fadeFrame=()=>{
      const progress=Math.min(1,(performance.now()-started)/durationMs);
      old.volume=masterVolume*(1-progress);
      target.volume=masterVolume*progress;
      if(progress<1){
        requestAnimationFrame(fadeFrame);
      }else{
        old.pause();
        old.currentTime=0;
        old.volume=0;
        target.volume=masterVolume;
        transitionRef.current=false;
      }
    };
    requestAnimationFrame(fadeFrame);
  }

  function handleAudioProgress(event){
    if(event.currentTarget!==audio.current)return;
    const player=event.currentTarget;
    const time=player.currentTime;
    setCurrentTime(time);

    if(abA!==null && abB!==null && abB>abA && time>=abB){
      player.currentTime=abA;
      return;
    }

    const remaining=(player.duration||0)-time;
    if(transitionMode!=='off' && remaining<=Math.max(10,crossfadeSeconds+8)){
      preloadNextTrack();
    }

    if(
      transitionMode==='crossfade' &&
      remaining<=crossfadeSeconds &&
      preloadedRef.current
    ){
      startDeckTransition(preloadedRef.current,crossfadeSeconds*1000);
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
    if(next && transitionMode!=='off' && getTrackSource(currentRef.current)!=='youtube'){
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
    if(!nodes)return;
    nodes.bass.gain.value=eqEnabled?eqBass:0;
    nodes.mid.gain.value=eqEnabled?eqMid:0;
    nodes.treble.gain.value=eqEnabled?eqTreble:0;
  },[eqEnabled,eqBass,eqMid,eqTreble]);

  function setupEqualizer(){
    if(!audioA.current || !audioB.current || eqNodesRef.current)return;
    try{
      const AudioContextClass=window.AudioContext||window.webkitAudioContext;
      if(!AudioContextClass)throw new Error('Web Audio is not supported.');
      const context=new AudioContextClass();
      const sourceA=context.createMediaElementSource(audioA.current);
      const sourceB=context.createMediaElementSource(audioB.current);
      const bass=context.createBiquadFilter();
      bass.type='lowshelf';
      bass.frequency.value=100;
      const mid=context.createBiquadFilter();
      mid.type='peaking';
      mid.frequency.value=1000;
      mid.Q.value=1;
      const treble=context.createBiquadFilter();
      treble.type='highshelf';
      treble.frequency.value=8000;
      sourceA.connect(bass);
      sourceB.connect(bass);
      bass.connect(mid);
      mid.connect(treble);
      treble.connect(context.destination);
      audioContextRef.current=context;
      eqNodesRef.current={bass,mid,treble};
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

    const next=!song.favorite;

    const {error}=await supabase.from('songs').update({favorite:next}).eq('id',song.id);

    if(error)setNotice(error.message);

    else setSongs(v=>v.map(s=>s.id===song.id?{...s,favorite:next}:s));

  }

  async function deleteSong(song){

    const {error}=await supabase.from('songs').update({deleted_at:new Date().toISOString()}).eq('id',song.id);

    if(error){setNotice(error.message);return}

    setSongs(v=>v.map(s=>s.id===song.id?{...s,deleted_at:new Date().toISOString()}:s));

    if(current?.id===song.id){stopAllPlayback(true)}

    setDialog(null);

    setNotice('Song moved to Recently Deleted. Your audio file is preserved.');

  }

  async function restoreSong(song){

    const {error}=await supabase.from('songs').update({deleted_at:null}).eq('id',song.id);

    if(error)setNotice(error.message);

    else{

      setSongs(v=>v.map(s=>s.id===song.id?{...s,deleted_at:null}:s));

      setNotice('Song restored to your library.');

    }

  }

  async function permanentlyDelete(song){

    const {error}=await supabase.from('songs').delete().eq('id',song.id);

    if(error){setNotice(error.message);return}

    setSongs(v=>v.filter(s=>s.id!==song.id));

    setNotice('Song record permanently deleted. Its stored audio file was not removed.');

  }

  async function addFolder(){

    setDialog({type:'folder',isPublic:true});

    setDialogText('');

  }

  async function saveFolder(){

    const name=dialogText.trim();

    if(!name)return;

    const {error}=await supabase.from('folders').insert({

      user_id:session.user.id,

      name,

      is_public:dialog?.isPublic!==false

    });

    if(error)setNotice(error.message);

    else{setDialog(null);await loadLibrary()}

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

    const ids=Array.isArray(p.song_ids)?p.song_ids:[];

    const next=remove?ids.filter(id=>id!==song.id):[...new Set([...ids,song.id])];

    const {error}=await supabase.from('playlists').update({song_ids:next}).eq('id',p.id);

    if(error)setNotice(error.message);

    else{

      setPlaylists(v=>v.map(x=>x.id===p.id?{...x,song_ids:next}:x));

      setNotice(remove?'Song removed from playlist.':'Song added to playlist.');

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

      setSelectedSongIds(current=>current.includes(song.id)?current:[...current,song.id]);

    },500);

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

    const el=document.querySelector('.im-add-songs-nav');

    const btn=el&&(el.matches('button')?el:(el.querySelector('button')||el));

    if(btn)btn.click();

    document.body.classList.remove('nav-open');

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

  function navigateLibraryFolder(nextFolder){

    setFolder(nextFolder);

    setSelectedSongIds([]);

    setSelectionMode(false);

    if(window.matchMedia('(max-width: 860px)').matches){

      document.body.classList.remove('nav-open');

    }

  }

  function toggleSongSelection(id){

    setSelectedSongIds(current=>current.includes(id)?current.filter(x=>x!==id):[...current,id]);

  }

  function toggleSelectVisible(){

    const ids=visible.map(song=>song.id);

    const allSelected=ids.length>0&&ids.every(id=>selectedSongIds.includes(id));

    setSelectedSongIds(current=>allSelected?current.filter(id=>!ids.includes(id)):[...new Set([...current,...ids])]);

  }

  async function bulkDeleteSelected(){

    const ids=selectedSongIds.filter(id=>visible.some(song=>song.id===id));

    if(!ids.length)return;

    if(!window.confirm(`Move ${ids.length} selected song(s) to Recently Deleted?`))return;

    const stamp=new Date().toISOString();

    const {error}=await supabase.from('songs').update({deleted_at:stamp}).in('id',ids);

    if(error){setNotice(error.message);return}

    setSongs(current=>current.map(song=>ids.includes(song.id)?{...song,deleted_at:stamp}:song));

    if(current&&ids.includes(current.id)){stopAllPlayback(true)}

    setSelectedSongIds([]);

    setNotice(`${ids.length} song(s) moved to Recently Deleted.`);

  }

  async function bulkRestoreSelected(){

    const ids=selectedSongIds.filter(id=>visible.some(song=>song.id===id&&song.deleted_at));

    if(!ids.length)return;

    if(!window.confirm(`Restore ${ids.length} selected song(s) to your library?`))return;

    const {error}=await supabase.from('songs').update({deleted_at:null}).in('id',ids);

    if(error){setNotice(error.message);return}

    setSongs(current=>current.map(song=>ids.includes(song.id)?{...song,deleted_at:null}:song));

    setSelectedSongIds([]);

    setNotice(`${ids.length} song(s) restored to your library.`);

  }

  async function bulkPermanentlyDeleteSelected(){

    const ids=selectedSongIds.filter(id=>visible.some(song=>song.id===id&&song.deleted_at));

    if(!ids.length)return;

    if(!window.confirm(`Permanently delete ${ids.length} selected song record(s)? The stored audio files will be kept.`))return;

    const {error}=await supabase.from('songs').delete().in('id',ids);

    if(error){setNotice(error.message);return}

    setSongs(current=>current.filter(song=>!ids.includes(song.id)));

    setSelectedSongIds([]);

    setNotice(`${ids.length} song record(s) permanently deleted. Stored audio files were kept.`);

  }

  async function bulkMoveSelected(folderId){

    const ids=selectedSongIds.filter(id=>visible.some(song=>song.id===id));

    if(!ids.length)return;

    const {error}=await supabase.from('songs').update({folder_id:folderId||null}).in('id',ids);

    if(error){setNotice(error.message);return}

    setSongs(current=>current.map(song=>ids.includes(song.id)?{...song,folder_id:folderId||null}:song));

    setSelectedSongIds([]);

    setNotice(`${ids.length} song(s) moved to the selected folder.`);

  }

  async function bulkAddSelectedToPlaylist(playlist){

    const ids=selectedSongIds.filter(id=>visible.some(song=>song.id===id));

    if(!ids.length)return;

    const next=[...new Set([...(Array.isArray(playlist.song_ids)?playlist.song_ids:[]),...ids])];

    const {error}=await supabase.from('playlists').update({song_ids:next}).eq('id',playlist.id);

    if(error){setNotice(error.message);return}

    setPlaylists(current=>current.map(item=>item.id===playlist.id?{...item,song_ids:next}:item));

    setSelectedSongIds([]);

    setNotice(`${ids.length} song(s) added to "${playlist.name}".`);

  }

  const activePlaylist=folder.startsWith('playlist:')

    ? playlists.find(p=>p.id===folder.slice(9))

    : null;

  const visibleBase=useMemo(()=>{

    let result=(folder==='global'

      ? publicSongs.map(s=>({...s,_isPublic:true}))

      : folder.startsWith('playlist:')

        ? [...songs,...publicSongs.map(s=>({...s,_isPublic:true}))]

        : songs

    ).filter(s=>{

      if(folder==='global')return true;

      if(s.deleted_at)return folder==='trash';

      if(folder==='trash')return false;

      if(folder==='all')return true;

      if(folder==='favorites')return !!s.favorite;

      if(folder==='unfiled')return !s.folder_id;

      if(folder==='recent')return recentIds.includes(s.id);

      if(folder==='most')return (s.play_count||0)>0;

      if(folder.startsWith('folder:'))return s.folder_id===folder.slice(7);

      if(folder.startsWith('playlist:')){

        const p=playlists.find(x=>x.id===folder.slice(9));

        return !!p&&(

          (p.song_ids||[]).includes(s.id)||

          (p.shared_song_ids||[]).includes(s.id)

        );

      }

      return false;

    });

    const q=search.trim().toLowerCase();

    if(q)result=result.filter(s=>`${s.title} ${s.artist||''} ${s.album||''} ${s.filename||''}`.toLowerCase().includes(q));

    if(sort==='az')result.sort((a,b)=>(a.title||'').localeCompare(b.title||''));

    if(sort==='za')result.sort((a,b)=>(b.title||'').localeCompare(a.title||''));

    if(sort==='plays')result.sort((a,b)=>(b.play_count||0)-(a.play_count||0));

    if(sort==='newest')result.sort((a,b)=>new Date(b.created_at||0)-new Date(a.created_at||0));

    return result;

  },[songs,publicSongs,folder,search,sort,playlists,recentIds]);

  // public folder view: Global Music songs linked to a public folder

  const visible=(()=>{

    if(typeof folder==='string'&&folder.startsWith('folder:')){

      const fid=folder.slice(7);

      const pf=folders.find(f=>f.id===fid)||publicFolders.find(f=>f.id===fid);

      if(pf&&pf.is_public){

        const ids=new Set(publicFolderSongs.filter(l=>l.folder_id===fid).map(l=>l.shared_song_id));

        const q=String(search||'').trim().toLowerCase();

        const linked=publicSongs.filter(x=>ids.has(x.id)).map(x=>({...x,_isPublic:true}))

          .filter(x=>!q||[x.title,x.artist,x.album,x.filename].some(v=>String(v||'').toLowerCase().includes(q)));

        const own=visibleBase.filter(x=>!x._isPublic);

        return [...own,...linked];

      }

    }

    return visibleBase;

  })();
  visibleRef.current=visible;

const playlistSongs = useMemo(()=>{

  if(!folder.startsWith("playlist:")) return [];

  const playlistId=folder.slice("playlist:".length);

  const playlist=playlists.find(p=>p.id===playlistId);

  if(!playlist)return [];

  const personalIds=Array.isArray(playlist.song_ids)?playlist.song_ids:[];

  const sharedIds=Array.isArray(playlist.shared_song_ids)?playlist.shared_song_ids:[];

  const personal=songs.filter(song=>personalIds.includes(song.id));

  const shared=publicSongs

    .filter(song=>sharedIds.includes(song.id))

    .map(song=>({...song,_isPublic:true}));

  return [...personal,...shared];

},[folder,playlists,songs,publicSongs]);

const heading=folder==='global'?'Global Music'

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

      <section className={'im-guest-card'+(guestPlayId?' has-mini':'')}>

        <header className="im-guest-head">

          <div className="im-guest-brand">

            <span className="im-guest-logo"></span>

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

            return (

              <div className={'im-grow'+(on?' is-on':'')} key={song.id}>

                <button type="button" className="im-gplay" aria-label={on&&guestPlaying?'Pause':'Play'} onClick={()=>guestPlay(song)}>

                  {on&&guestPlaying?<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><rect x="6" y="5" width="4" height="14" rx="1" fill="currentColor"/><rect x="14" y="5" width="4" height="14" rx="1" fill="currentColor"/></svg>:<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M8 5v14l11-7z" fill="currentColor"/></svg>}

                </button>

                <div className="im-ginfo">

                  <b>{song.title||song.filename}</b>

                  <small>{song.artist||'Unknown artist'}{song.album?' - '+song.album:''}</small>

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

      <div className="auth-glow glow-one"></div><div className="auth-glow glow-two"></div>

      <div className="rain-decoration rain-one">{'\u266B'}</div><div className="rain-decoration rain-two">{'\u266A'}</div>

      <section className="auth-card">

        <div className="auth-logo"><div className="auth-logo-icon"><Music2 size={28}/></div><div><span>ISAI</span> <b>MAZHAI</b><small>YOUR PERSONAL MUSIC CLOUD</small></div></div>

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

  return (
    <div className="app">
      {jamOpen&&<JamRooms supabase={supabase} session={session} songs={publicSongs} audio={audio} current={current} playing={playing} onPlaySong={playSong} onClose={()=>setJamOpen(false)}/>}
      <OnlineMusic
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
      />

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
          if(e.currentTarget===audio.current)setDuration(e.currentTarget.duration||0);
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
          if(e.currentTarget===audio.current)setDuration(e.currentTarget.duration||0);
        }}
        onDurationChange={e=>{
          if(e.currentTarget===audio.current)setDuration(e.currentTarget.duration||0);
        }}
        onTimeUpdate={handleAudioProgress}/>

      <header>

        <div className="brand small"><Music2/><div><b>Isai Mazhai</b><small>{'\u0B87\u0B9A\u0BC8 \u0BAE\u0BB4\u0BC8'}</small></div></div>

        <div className="user"><span>{session.user.email}</span><button className="iconbtn" onClick={signOut} title="Sign out"><LogOut size={18}/></button></div>

      </header>

      <div className="layout">

        <aside className="sidebar">

          <button className={folder==='all'?'selected':''} onClick={()=>navigateLibraryFolder('all')}><Music2/> All songs <span>{songs.filter(s=>!s.deleted_at).length}</span></button>

          <button className="im-add-songs-nav" onClick={()=>setAddSongsOpen(v=>!v)}><Plus size={17}/> Add Songs</button>

          <button className={folder==='global'?'selected':''} onClick={()=>navigateLibraryFolder('global')}>

            <Music2 size={18}/> Global Music <span>{publicSongs.length}</span>

          </button>

          <button type="button" className="im-jam-nav" onClick={()=>setOnlineMusicOpen(true)}>Online Music</button>

      <button type="button" className="im-jam-nav" onClick={()=>setJamOpen(true)}>Jam Rooms</button>

          <button className={folder==='favorites'?'selected':''} onClick={()=>navigateLibraryFolder('favorites')}><Heart/> Favourites</button>

          <button className={folder==='recent'?'selected':''} onClick={()=>navigateLibraryFolder('recent')}><Clock/> Recently played</button>

          <button className={folder==='most'?'selected':''} onClick={()=>navigateLibraryFolder('most')}><ArrowUpDown/> Most played</button>

          <div className="sidehead">FOLDERS <button onClick={addFolder}><Plus size={16}/></button></div>

          {folders.map(f=>{
            const count=songs.filter(song=>!song.deleted_at&&song.folder_id===f.id).length+(f.is_public?publicFolderSongs.filter(l=>l.folder_id===f.id).length:0);
            const ownsFolder=!f.user_id||session?.user?.id===f.user_id;
            return <div key={f.id} className="im-folder-row">
              <button type="button" className={`im-folder-open ${folder===`folder:${f.id}`?'selected':''}`} onClick={()=>navigateLibraryFolder(`folder:${f.id}`)}>
                <span className="im-folder-label">{f.name}</span>
                <span className="folder-song-count">{count}</span>
              </button>
              {ownsFolder&&<button type="button" className="im-folder-rename" title="Rename folder" aria-label={`Rename folder ${f.name}`} onClick={(e)=>{e.stopPropagation();openFolderRename(f);}}>
                <Pencil size={14}/>
              </button>}
              {session?.user?.id===f.user_id&&<button type="button" className="im-folder-delete" title="Delete folder" aria-label={`Delete folder ${f.name}`} onClick={(e)=>{e.stopPropagation();if(window.confirm(`Delete "${f.name}"? Songs will remain in your library.`))deleteFolderById(f.id);}}>
                <Trash2 size={15}/>
              </button>}
            </div>;
          })}

          <div className="sidehead">PLAYLISTS</div>

          {playlists.map(p=>(

            <div className={`playlist-row ${folder===`playlist:${p.id}`?'selected':''}`} key={p.id}>

              <button className="playlist-name" onClick={()=>navigateLibraryFolder(`playlist:${p.id}`)}>

                <ListMusic size={15}/>

                {p.name}

                <span className="playlist-song-count">{(p.song_ids||[]).length+(p.shared_song_ids||[]).length}</span>

              </button>

              <button className="iconbtn playlist-menu" title="Playlist options" onClick={()=>{setDialog({type:'playlistMenu',playlist:p});setDialogText(p.name)}}><MoreHorizontal size={17}/></button>

            </div>

          ))}

          <div className="newplaylist"><input placeholder="New playlist" value={playlistName} onChange={e=>setPlaylistName(e.target.value)}/><button onClick={addPlaylist}><Plus size={16}/></button></div>

          <div className="sidehead">LIBRARY</div>

          <button className={folder==='trash'?'selected':''} onClick={()=>navigateLibraryFolder('trash')}><Trash2/> Recently Deleted <span>{songs.filter(s=>s.deleted_at).length}</span></button>

        </aside>

        <section className="content">

          {addSongsOpen&&(

            <div className="im-add-songs-panel">

              <div className="im-add-songs-heading">

                <div><p className="eyebrow">YOUR MUSIC LIBRARY</p><h2>Add Songs</h2><p>Upload audio files or import a ZIP archive.</p></div>

                <button className="iconbtn" onClick={()=>setAddSongsOpen(false)} aria-label="Close Add Songs"><X size={19}/></button>

              </div>

              <label className="im-upload-label" htmlFor="im-upload-folder">Save songs to</label>

              <select id="im-upload-folder" value={uploadFolderId} onChange={e=>setUploadFolderId(e.target.value)}>

                <option value="">Main library</option>

                {folders.map(f=><option key={f.id} value={f.id}>{f.name}</option>)}

              </select>

              <div className="im-upload-actions">

                <button onClick={()=>fileInput.current?.click()} disabled={busy}><Upload size={17}/> Choose audio files</button>

                <button className="primary" onClick={()=>zipInput.current?.click()} disabled={busy}><CloudUpload size={17}/> Import ZIP</button>

              </div>

              <input ref={fileInput} hidden type="file" multiple accept="audio/*,.m4a,.flac,.opus" onChange={e=>{uploadFiles(e.target.files,uploadFolderId||null);e.target.value=''}}/>

              <input ref={zipInput} hidden type="file" accept=".zip,application/zip" onChange={e=>{if(e.target.files[0])importZip(e.target.files[0]);e.target.value=''}}/>

              {busy&&<p className="im-upload-status">Uploading songs?</p>}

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

                  onChange={e=>{

                    prepareStudioFiles(e.target.files);

                    e.target.value='';

                  }}

                />

                <button

                  type="button"

                  className="im-studio-select"

                  onClick={()=>studioInput.current?.click()}

                  disabled={studioBusy || busy}

                >

                  <Upload size={17}/>

                  Choose audio or video files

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

                          <button type="button" onClick={()=>downloadStudioItem(item)} disabled={studioBusy}>

                            Download

                          </button>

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

                      <button type="button" onClick={downloadStudioZip} disabled={studioBusy}>

                        Download all as ZIP

                      </button>

                      <button type="button" className="primary" onClick={saveStudioToLibrary} disabled={studioBusy || busy}>

                        Save to music library

                      </button>

                      <button type="button" onClick={()=>setStudioItems([])} disabled={studioBusy}>

                        Clear

                      </button>

                    </div>

                  </>

                )}

                <div className="im-studio-youtube">

                  <b>Zip folder downloader</b>

                  <p>Open the external downloader to prepare a ZIP folder. Import the downloaded ZIP into Isai Mazhai using the Import ZIP option above.</p>

                  <a

                    className="im-zip-downloader-link"

                    href="https://oneforalldownloader.com/"

                    target="_blank"

                    rel="noopener noreferrer"

                  >

                    Open Zip folder downloader &rarr;

                  </a>

                </div>

              </section>

              <p className="im-upload-help">If a duplicate is found, you can choose to save both copies or keep the existing one.</p>

            </div>

          )}

          {notice&&<div className="notice">{notice}<button onClick={()=>setNotice('')}><X size={14}/></button></div>}

          <div className="im-library-heading">

            <p className="eyebrow">YOUR MUSIC LIBRARY</p>

            <h1>{heading}</h1>

          </div>

          <div className="toolbar">

            <div className="search"><Search size={17}/><input placeholder="Search title, artist, album or filename" value={search} onChange={e=>setSearch(e.target.value)}/></div>

            <select value={sort} onChange={e=>setSort(e.target.value)} aria-label="Sort songs">

              <option value="newest">Newest first</option><option value="az">Title A-Z</option><option value="za">Title Z-A</option><option value="plays">Most played</option>

            </select>

            <span>{busy?'Working...':`${visible.length} songs`}</span>

          </div>

          {folder==='trash'&&(

            <div className="im-trash-select-row">

              <button type="button" onClick={()=>{

                setSelectedSongIds([]);

                setSelectionMode(value=>!value);

              }}>

                {selectionMode?'Cancel selection':'Select songs'}

              </button>

            </div>

          )}

          <div className="im-feature-strip">

            <button onClick={()=>setDialog({type:'diary'})}>Music diary</button>

            <button type="button" className="im-global-btn" onClick={()=>navigateLibraryFolder('global')}>Global Music</button>

            {currentFolderId()&&(()=>{
              const activeFolderObj=[...folders,...publicFolders].find(f=>f.id===currentFolderId());
              const canManage=activeFolderObj&&(!activeFolderObj.is_public||!activeFolderObj.user_id||activeFolderObj.user_id===session?.user?.id);
              return canManage?(
                <>
                  <button type="button" onClick={()=>openFolderRename(activeFolderObj)}>Rename folder</button>
                  <button type="button" className="im-danger-chip" onClick={()=>deleteFolderById(currentFolderId())}>Delete folder</button>
                </>
              ):null;
            })()}

            <button onClick={startSmartMix}>Smart DJ</button>

            <input id="im-backup-file" type="file" accept=".json,application/json" style={{display:'none'}} onChange={restoreLibraryBackup}/>

            <button onClick={()=>document.getElementById('im-backup-file')?.click()} disabled={backupBusy}>Restore backup</button>

            <button onClick={exportLibraryBackup} disabled={backupBusy}>

              {backupBusy?'Working...':'Export backup'}

            </button>

            {current&&!current._isOnline&&<button onClick={downloadCurrentSong}>Download current song</button>}

          </div>

          {current&&(()=>{

            const recommendations=getSimilarSongs();

            return recommendations.length>0&&(

              <section className="similar-panel">

                <div className="similar-heading">

                  <div><b>Similar Songs</b><small>Based on this track's artist, album and title</small></div>

                  <span>{recommendations.length} matches</span>

                </div>

                <div className="similar-list">

                  {recommendations.slice(0,6).map(song=>(

                    <div className="similar-song" key={song.id}>

                      <div><b>{song.title}</b><small>{song.artist||song.album||song.filename}</small></div>

                      <button onClick={()=>playSong(song)}>Play</button>

                    </div>

                  ))}

                </div>

              </section>

            );

          })()}

          {visible.length>0&&selectionMode&&(

            <div className="im-bulk-toolbar">

              <label className="im-select-all">

                <input type="checkbox"

                  checked={visible.length>0&&visible.every(song=>selectedSongIds.includes(song.id))}

                  onChange={toggleSelectVisible}/>

                Select all

              </label>

              {selectedSongIds.length>0&&(

                <>

                  <span className="im-selected-count">{selectedSongIds.filter(id=>visible.some(song=>song.id===id)).length} selected</span>

                  {folder==='trash'?(

                    <>

                      <button type="button" onClick={bulkRestoreSelected}>Restore selected</button>

                      <button type="button" className="im-bulk-delete" onClick={bulkPermanentlyDeleteSelected}>Permanently delete</button>

                    </>

                  ):(

                    <>

                      <button type="button" onClick={()=>bulkMoveSelected(null)}>Move to Unfiled</button>

                      {folders.map(f=><button type="button" key={f.id} onClick={()=>bulkMoveSelected(f.id)}>Folder: {f.name}</button>)}

                      {playlists.map(p=><button type="button" key={p.id} onClick={()=>bulkAddSelectedToPlaylist(p)}>Add to: {p.name}</button>)}

                      <button type="button" className="im-bulk-delete" onClick={bulkDeleteSelected}>Delete selected</button>

                    </>

                  )}

                  <button type="button" onClick={()=>{setSelectedSongIds([]);setSelectionMode(false)}}>Clear</button>

                </>

              )}

            </div>

          )}

          <div className="songlist">

            {visible.map(s=>(

              <div className={`song ${current?.id===s.id?'active':''}`} key={s.id}

                onPointerDown={e=>startSongLongPress(e,s)}

                onPointerUp={cancelSongLongPress}

                onPointerLeave={cancelSongLongPress}

                onPointerCancel={cancelSongLongPress}

                onClickCapture={handleSongClickCapture}>

                {selectionMode&&!s._isPublic&&(

                  <input className="im-song-select" type="checkbox"

                    aria-label={`Select ${s.title||s.filename}`}

                    checked={selectedSongIds.includes(s.id)}

                    onChange={()=>toggleSongSelection(s.id)}/>

                )}

                <button className="cover" onClick={()=>playSong(s)}>{current?.id===s.id&&playing?<Pause/>:<Play/>}</button>

                <div className="songinfo">

                  <b>{s.title}</b>

                  <small>

                    {s.artist||s.filename}{s.album?` \u00b7 ${s.album}`:''}

                    {folder==='all'&&!s._isPublic&&(

                      <span className="song-folder-label">

                        {' \u00b7 '}{folders.find(f=>f.id===s.folder_id)?.name||'Unfiled'}

                      </span>

                    )}

                  </small>

                </div>

                {folder==='trash'?(

                  <>

                    <button className="iconbtn" title="Restore song" onClick={()=>restoreSong(s)}><RotateCcw size={17}/></button>

                    <button className="iconbtn" title="Permanently delete record" onClick={()=>setDialog({type:'permanent',song:s})}><Trash size={17}/></button>

                  </>

                ):(

                  <>

                    {!s._isPublic&&(<button className={`iconbtn ${s.favorite?'liked':''}`} onClick={()=>toggleFav(s)} title="Favourite"><Heart size={18} fill={s.favorite?'currentColor':'none'}/></button>)}

                    {(!s._isPublic||session)&&(<button className="iconbtn" title="Song options" onClick={()=>setMenuSong(menuSong===s.id?null:s.id)}><MoreHorizontal size={18}/></button>)}

                    {menuSong===s.id&&s._isPublic&&session&&(
                      <div className="song-actions im-public-menu">
                        <button type="button" onClick={()=>{playNextInQueue({...s,_isPublic:true,source:'global'});setMenuSong(null)}}>Play next</button>
                        <button type="button" onClick={()=>{addToQueue({...s,_isPublic:true,source:'global'});setMenuSong(null)}}>Add to queue</button>
                        <button type="button" onClick={()=>openAddTo(s,'public')}>Add to folder</button>
                      </div>
                    )}

                    {menuSong===s.id&&!s._isPublic&&(
                      <div className="song-actions">
                        <button type="button" onClick={()=>{playNextInQueue({...s,source:'personal'});setMenuSong(null)}}>Play next</button>
                        <button type="button" onClick={()=>{addToQueue({...s,source:'personal'});setMenuSong(null)}}>Add to queue</button>
                        <button type="button" onClick={()=>{cacheSongForOffline(s);setMenuSong(null)}}>Save for offline</button>
                        <button type="button" onClick={()=>{publishSongToGlobal(s);setMenuSong(null)}}>Publish to Global Music</button>
                        <button type="button" onClick={()=>openSongEdit(s)}><FileEdit size={15}/> Edit details, notes & lyrics</button>
                        <button type="button" className="im-sub-toggle" onClick={()=>openAddTo(s,'folder')}>Add to folder</button>
                        <button type="button" className="im-sub-toggle" onClick={()=>openAddTo(s,'playlist')}>Add to playlist</button>
                        <button type="button" className="danger-action" onClick={()=>{setMenuSong(null);setDialog({type:'deleteSong',song:s})}}><Trash2 size={15}/> Move to Recently Deleted</button>
                      </div>
                    )}

                  </>

                )}

              </div>

            ))}

            {!visible.length&&<div className="empty"><Music2 size={38}/><h3>{folder==='trash'?'Recently Deleted is empty':'Your library is waiting'}</h3><p>{folder==='trash'?'Deleted songs will appear here so you can restore them.':'Import a ZIP or add audio files to start listening.'}</p></div>}

          </div>

        </section>

      </div>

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

        const song=(kind==='public'?publicSongs:songs).find(x=>x.id===addTo.id);

        if(!song)return null;

        const q=addToSearch.trim().toLowerCase();

        let items=[];

        if(kind==='public'){

          items=publicFolders.map(x=>({id:x.id,name:x.name,raw:x,

            count:publicFolderSongs.filter(l=>l.folder_id===x.id).length,

            on:publicFolderSongs.some(l=>l.folder_id===x.id&&l.shared_song_id===song.id)}));

        }else if(kind==='folder'){

          items=folders.filter(isMyFolder).map(x=>({id:x.id,name:x.name,raw:x,

            count:songs.filter(y=>!y.deleted_at&&y.folder_id===x.id).length,

            on:song.folder_id===x.id}));

        }else{

          items=playlists.map(x=>({id:x.id,name:x.name,raw:x,

            count:(x.song_ids||[]).length,

            on:(x.song_ids||[]).includes(song.id)}));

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

      {queueOpen&&<div className="im-queue-panel">
        <div className="im-queue-head">
          <div className="im-queue-tabs">
            <button type="button" className={queueTab==='queue'?'active':''} onClick={()=>setQueueTab('queue')}>Up next ({smartQueue.length})</button>
            <button type="button" className={queueTab==='history'?'active':''} onClick={()=>setQueueTab('history')}>History ({historyItems.length})</button>
          </div>
          <span>
            {queueTab==='queue'&&smartQueue.length>1&&<button type="button" className="im-q-btn" onClick={shuffleQueue} title="Shuffle queue">Shuffle</button>}
            {queueTab==='queue'&&smartQueue.length>0&&<button type="button" className="im-q-btn" onClick={clearQueue}>Clear</button>}
            {queueTab==='history'&&historyItems.length>0&&<button type="button" className="im-q-btn" onClick={()=>setHistoryItems([])}>Clear</button>}
            <button type="button" className="im-q-btn" aria-label="Close queue" onClick={()=>setQueueOpen(false)}>&times;</button>
          </span>
        </div>
        {queueTab==='queue'?(
          smartQueue.length?<ol className="im-queue-list">
            {smartQueue.map((q,i)=>{
              const s=(getTrackSource(q)==='personal'?songs.find(x=>x.id===q.id):null)||q;
              const src=getTrackSource(s);
              return <li key={q.id+'-'+i} className="im-queue-row">
                <button type="button" className="im-q-title" onClick={()=>{removeFromQueue(i);playSong(s)}}>
                  <span className={`im-source-pill is-${src}`}>{getSourceBadgeLabel(s)}</span>
                  <span className="im-q-text">
                    <b>{s.title||s.filename}</b>
                    {s.artist&&<small>{s.artist}</small>}
                  </span>
                </button>
                <div className="im-q-controls">
                  <button type="button" className="im-q-move" disabled={i===0} title="Move up" aria-label="Move up" onClick={()=>moveQueueItem(i,i-1)}><ChevronUp size={14}/></button>
                  <button type="button" className="im-q-move" disabled={i===smartQueue.length-1} title="Move down" aria-label="Move down" onClick={()=>moveQueueItem(i,i+1)}><ChevronDown size={14}/></button>
                  <button type="button" className="im-q-x" title="Remove" aria-label="Remove from queue" onClick={()=>removeFromQueue(i)}>&times;</button>
                </div>
              </li>;
            })}
          </ol>:<p className="im-queue-empty">Queue empty. Add songs from your library or Online Music.</p>
        ):(
          historyItems.length?<ol className="im-queue-list">
            {historyItems.map((h,i)=>{
              const src=getTrackSource(h);
              return <li key={h.id+'-hist-'+i} className="im-queue-row">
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
                  <button type="button" className="im-q-btn" title="Add to queue" onClick={()=>{
                    const match=src==='personal'?songs.find(x=>x.id===h.id):null;
                    addToQueue(match||h);
                    setNotice(`Added to queue: ${h.title}`);
                  }}>+Q</button>
                </div>
              </li>;
            })}
          </ol>:<p className="im-queue-empty">Listening history is empty. Play any song to track activity.</p>
        )}
      </div>}

      {current&&<footer className="player player-advanced">
        <div className="player-main">
          <div className="songinfo player-song im-player-song-wrap">
            {current.artwork
              ?<img className="im-player-art" src={current.artwork} alt="" loading="lazy"/>
              :<div className="im-player-art im-player-art-fallback"><Music2 size={18}/></div>}
            <div className="im-player-meta">
              <div className="im-player-title-row">
                <span className={`im-source-pill is-${getTrackSource(current)}`}>{getSourceBadgeLabel(current)}</span>
                <b>{current.title}</b>
              </div>
              <small>{current.artist||current.filename}</small>
            </div>
          </div>

          <div className="controls">
            <button className={shuffle?'player-active':''} title="Shuffle" onClick={()=>{preloadedRef.current=null;setShuffle(v=>!v)}}><Shuffle size={16}/></button>
            <button title="Previous" onClick={()=>playStep(-1)}><SkipBack size={18}/></button>
            <button className="play" title={playing?'Pause':'Play'} onClick={togglePlayPause}>{playing?<Pause size={18}/>:<Play size={18}/>}</button>
            <button title="Next" onClick={()=>playStep(1)}><SkipForward size={18}/></button>
            <button className={repeatMode!=='off'?'player-active':''} title={`Repeat: ${repeatMode}`} onClick={()=>{
              setRepeatMode(v=>v==='off'?'all':v==='all'?'one':'off');
            }}>{repeatMode==='one'?<Repeat1 size={16}/>:<Repeat size={16}/>}</button>
          </div>

          <div className="player-timeline">
            <span>{formatTime(currentTime)}</span>
            <input aria-label="Seek song" type="range" min="0" max={duration||0}
              step="0.1" value={Math.min(currentTime,duration||0)}
              onChange={e=>seekUnified(Number(e.target.value))}/>
            <span>{formatTime(duration)}</span>
          </div>
        </div>

        <div className="player-tools">
          <button className={queueOpen?'player-active':''} title="Up next & history" onClick={()=>setQueueOpen(v=>!v)}>Queue{smartQueue.length?` (${smartQueue.length})`:''}</button>
          <button type="button" className="eq-open-button settings-open-button" onClick={()=>setSettingsOpen(true)}>Settings</button>
          {getTrackSource(current)!=='youtube'&&(
            <>
              <button onClick={()=>{
                if(audio.current){
                  if(abA===null){setAbA(audio.current.currentTime);setAbB(null)}
                  else if(abB===null){setAbB(audio.current.currentTime)}
                  else{setAbA(null);setAbB(null)}
                }
              }} title="Set A and B loop points">
                {abA===null?'Set A':abB===null?'Set B':'Clear A-B'}
              </button>
              <span className="player-status">
                {abA!==null?`A ${formatTime(abA)}${abB!==null?` - B ${formatTime(abB)}`:''}`:'A-B off'}
              </span>
            </>
          )}
          <button title={muted?'Unmute':'Mute'} onClick={()=>setMuted(v=>!v)}>
            {muted?<VolumeX size={15}/>:<Volume2 size={15}/>}
          </button>
          <input className="volume-slider" aria-label="Volume" type="range"
            min="0" max="1" step="0.01" value={muted?0:volume}
            onChange={e=>{setVolume(Number(e.target.value));setMuted(false)}}/>
        </div>
      </footer>}

    {!current&&<button type="button" className="eq-open-button settings-open-button im-floating-settings" onClick={()=>setSettingsOpen(true)}>Settings</button>}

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
          <div className="transition-controls">
            <button className={transitionMode==='crossfade'?'player-active':''} onClick={()=>setTransitionMode(v=>v==='crossfade'?'off':'crossfade')}>Crossfade {transitionMode==='crossfade'?'ON':'OFF'}</button>
            <button className={transitionMode==='gapless'?'player-active':''} onClick={()=>setTransitionMode(v=>v==='gapless'?'off':'gapless')}>Gapless {transitionMode==='gapless'?'ON':'OFF'}</button>
            {transitionMode==='crossfade'&&<label>Fade {crossfadeSeconds}s
              <input type="range" min="1" max="10" value={crossfadeSeconds} onChange={e=>setCrossfadeSeconds(Number(e.target.value))}/>
            </label>}
          </div>
          <div className="eq-panel">
          <div className="eq-heading">
            <b>Equalizer</b>
            <button type="button" onClick={()=>setEqEnabled(v=>!v)} className={eqEnabled?'eq-toggle active':'eq-toggle'}>{eqEnabled?'ON':'OFF'}</button>
            <button type="button" onClick={()=>{setEqEnabled(true);setEqBass(8);setEqMid(0);setEqTreble(2)}} className="eq-boost">Bass Boost</button>
            <button type="button" onClick={()=>{setEqBass(0);setEqMid(0);setEqTreble(0);setEqEnabled(false)}} className="eq-reset">Reset</button>
          </div>
          <label>Bass <span>{eqBass} dB</span><input type="range" min="-12" max="12" step="1" value={eqBass} onChange={e=>setEqBass(Number(e.target.value))}/></label>
          <label>Mid <span>{eqMid} dB</span><input type="range" min="-12" max="12" step="1" value={eqMid} onChange={e=>setEqMid(Number(e.target.value))}/></label>
          <label>Treble <span>{eqTreble} dB</span><input type="range" min="-12" max="12" step="1" value={eqTreble} onChange={e=>setEqTreble(Number(e.target.value))}/></label>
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

              <QRCodeSVG value={dialogText||"Isai Mazhai"} size={220} level="M" bgColor="#ffffff" fgColor="#111111" includeMargin={true}/>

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

        </div>

      </div>}

    </div>

  );

}

createRoot(document.getElementById('root')).render(<App/>);

if('serviceWorker' in navigator && import.meta.env.PROD){

  window.addEventListener('load',()=>navigator.serviceWorker.register('/sw.js').catch(()=>{}));

}

