import React, {useEffect, useMemo, useRef, useState} from 'react';

import {createRoot} from 'react-dom/client';

import {createClient} from '@supabase/supabase-js';

import { Unzip, UnzipInflate } from 'fflate';

import { QRCodeSVG } from 'qrcode.react';

import {

  Cloud, CloudUpload, Heart, LogOut, Music2, Pause, Play, Plus,

  Search, SkipBack, SkipForward, Trash2, Upload, X, Pencil,

  RotateCcw, MoreHorizontal, ListMusic, Clock, ArrowUpDown,

  FileEdit, Trash

} from 'lucide-react';

import './style.css';



const env = import.meta.env;

const supabase = env.VITE_SUPABASE_URL && env.VITE_SUPABASE_ANON_KEY

  ? createClient(env.VITE_SUPABASE_URL, env.VITE_SUPABASE_ANON_KEY)

  : null;



const audioTypes = new Set(['mp3','m4a','aac','wav','flac','ogg','opus']);

const extOf = n => (n.split('.').pop() || '').toLowerCase();

const titleOf = n => n.replace(/\.[^.]+$/,'').replace(/[_-]+/g,' ').trim();



function App(){

  const [session,setSession]=useState(null);

  const [email,setEmail]=useState('');

  const [password,setPassword]=useState('');

  const [authMode,setAuthMode]=useState('signin');

  const [notice,setNotice]=useState('');

  const [songs,setSongs]=useState([]);

  const [folders,setFolders]=useState([]);

  const [playlists,setPlaylists]=useState([]);

  const [publicSongs,setPublicSongs]=useState([]);
  const [publicFolderSongs,setPublicFolderSongs]=useState([]);

  // Public library loader: available to guests and signed-in users.
  useEffect(()=>{
    let active=true;

    async function loadPublicLibrary(){
      if(!supabase)return;

      const [songsResult,foldersResult,linksResult] = await Promise.all([
        supabase.from('shared_songs').select('*').order('created_at',{ascending:false}),
        supabase.from('folders').select('*').eq('is_public',true).order('name'),
        supabase.from('public_folder_songs').select('*')
      ]);

      if(!active)return;

      if(songsResult.error) console.error('Public music loading failed:',songsResult.error.message);
      else setPublicSongs(songsResult.data||[]);

      if(foldersResult.error) console.error('Public folders loading failed:',foldersResult.error.message);
      else setFolders(current=>{
        const privateFolders=current.filter(f=>!f.is_public);
        const publicFolders=foldersResult.data||[];
        const byId=new Map([...privateFolders,...publicFolders].map(f=>[f.id,f]));
        return [...byId.values()].sort((a,b)=>a.name.localeCompare(b.name));
      });

      if(linksResult.error) console.error('Public folder songs loading failed:',linksResult.error.message);
      else setPublicFolderSongs(linksResult.data||[]);
    }

    loadPublicLibrary();

    return ()=>{active=false};
  },[]);



  const [guestBrowse,setGuestBrowse]=useState(false);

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

  const [recentIds,setRecentIds]=useState([]);

  const [smartQueue,setSmartQueue]=useState([]);
  const [queueOpen,setQueueOpen]=useState(false);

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



  useEffect(()=>{

    [audioA.current,audioB.current].forEach(player=>{

      if(player){

        player.volume=muted?0:volume;

        player.playbackRate=speed;

      }

    });

  },[volume,muted,speed]);



  useEffect(()=>()=> {

    if(sleepTimerRef.current) clearTimeout(sleepTimerRef.current);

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

    await supabase.auth.signOut();

    setCurrent(null);setPlaying(false);setUrl('');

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

async function getSongPlaybackUrl(song){
    const storedPath=String(song?.storage_path||'');
    if(song?._isPublic) {
      const {data,error}=supabase.storage.from('public-music').getPublicUrl(storedPath);
      if(error) throw error;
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
  }

  async function playSong(song){

    if(!song)return;

    let audioUrl;
    try{
      audioUrl=await getSongPlaybackUrl(song);
    }catch(error){
      setNotice(error.message);
      return;
    }



    transitionRef.current=false;

    preloadedRef.current=null;

    preloadingRef.current=false;



    const oldA=audioA.current;

    const oldB=audioB.current;

    if(oldA){oldA.pause();oldA.volume=muted?0:volume;}

    if(oldB){oldB.pause();oldB.volume=0;}



    activeDeckRef.current=0;

    audio.current=oldA;

    setCurrent(song);

    setUrl(audioUrl);

    setPlaying(true);

    setCurrentTime(0);

    setDuration(0);

    setRecentIds(old=>[song.id,...old.filter(id=>id!==song.id)].slice(0,20));



    await supabase.from('songs').update({

      play_count:(song.play_count||0)+1,

      last_played_at:new Date().toISOString()

    }).eq('id',song.id);



    setSongs(old=>old.map(item=>item.id===song.id?{

      ...item,

      play_count:(item.play_count||0)+1,

      last_played_at:new Date().toISOString()

    }:item));



    setTimeout(()=>{

      const player=audioA.current;

      if(!player)return;

      audio.current=player;

      player.src=audioUrl;

      player.volume=muted?0:volume;

      player.playbackRate=speed;

      player.load();

      player.play().catch(()=>setPlaying(false));

    },150);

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

    if(!current || !url){

      setNotice('Play a song first.');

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

    if(direction>0 && smartQueue.length){

      const [next,...remaining]=smartQueue;

      setSmartQueue(remaining);

      playSong(next);

      return;

    }

    if(!visible.length)return;

    const index=visible.findIndex(song=>song.id===current?.id);

    let nextIndex=index+direction;

    if(shuffle && visible.length>1){

      const choices=visible.filter(song=>song.id!==current?.id);

      const chosen=choices[Math.floor(Math.random()*choices.length)];

      if(chosen)playSong(chosen);

      return;

    }

    if(repeatMode==='all'){

      if(nextIndex<0)nextIndex=visible.length-1;

      if(nextIndex>=visible.length)nextIndex=0;

    }

    if(nextIndex>=0 && nextIndex<visible.length)playSong(visible[nextIndex]);

  }



  function getNextTransitionSong(){
    if(smartQueue.length){
      const q=smartQueue[0];
      return songs.find(s=>s.id===q.id)||q;
    }
    const list=visible;
    if(!list.length) return null;
    const idx=list.findIndex(s=>s.id===current?.id);
    if(shuffle && list.length>1){
      const choices=list.filter(s=>s.id!==current?.id);
      return choices[Math.floor(Math.random()*choices.length)]||null;
    }
    let n=idx+1;
    if(n>=list.length){
      if(repeatMode==='all') n=0; else return null;
    }
    return list[n]||null;
  }



  async function preloadNextTrack(){

    if(preloadingRef.current || preloadedRef.current || transitionRef.current)return;

    if(transitionMode==='off' || (abA!==null && abB!==null))return;



    const song=getNextTransitionSong();

    if(!song)return;



    const target=activeDeckRef.current===0?audioB.current:audioA.current;

    if(!target)return;



    preloadingRef.current=true;

    try{

      const audioUrl=await getSongPlaybackUrl(song);



      if(transitionRef.current)return;



      target.pause();

      target.src=audioUrl;

      target.volume=0;

      target.playbackRate=speed;

      target.load();



      preloadedRef.current={

        song,

        url:audioUrl,

        deck:activeDeckRef.current===0?1:0

      };

    }catch(error){

      setNotice('Next track preload failed: '+error.message);

    }finally{

      preloadingRef.current=false;

    }

  }



  async function startDeckTransition(next,durationMs){

    if(!next || transitionRef.current)return;



    const target=next.deck===0?audioA.current:audioB.current;

    const old=audio.current;

    if(!target || !old || target.readyState<2)return;



    transitionRef.current=true;

    target.currentTime=0;

    target.volume=durationMs>0?0:(muted?0:volume);

    target.playbackRate=speed;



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

    setRecentIds(items=>[next.song.id,...items.filter(id=>id!==next.song.id)].slice(0,20));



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



    preloadedRef.current=null;



    const masterVolume=muted?0:volume;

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



    if(repeatMode==='one'){

      if(audio.current){

        audio.current.currentTime=0;

        audio.current.play().catch(()=>setPlaying(false));

      }

      return;

    }



    const next=preloadedRef.current;

    if(next && transitionMode!=='off'){

      const nextDeck=next.deck===0?audioA.current:audioB.current;

      if(nextDeck && nextDeck.readyState>=2){

        startDeckTransition(next,0);

        return;

      }

      console.warn('[Player] Preloaded track not ready. Using normal playback.');

    }



    const song=getNextTransitionSong();

    if(song){

      if(smartQueue.length && smartQueue[0].id===song.id){

        setSmartQueue(items=>items.slice(1));

      }

      playSong(song);

    }else{

      setPlaying(false);

    }

  }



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

    if(sleepTimerRef.current) clearTimeout(sleepTimerRef.current);

    if(minutes>0){

      sleepTimerRef.current=setTimeout(()=>{

        if(audio.current) audio.current.pause();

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

    if(current?.id===song.id){setCurrent(null);setUrl('');setPlaying(false)}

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

  async function addPublicSongToFolder(song){
    if(!session?.user?.id){
      setNotice('Please sign in to add songs to public folders.');
      return;
    }

    const available = folders.filter(f=>f.is_public);
    if(!available.length){
      setNotice('No public folders are available.');
      return;
    }

    const choice = window.prompt(
      'Enter the number of the public folder:\n' +
      available.map((f,i)=>`${i+1}. ${f.name}`).join('\n')
    );
    if(choice===null)return;

    const index=Number(choice)-1;
    const target=available[index];
    if(!target){
      setNotice('Invalid folder selection.');
      return;
    }

    const {error}=await supabase.from('public_folder_songs').insert({
      folder_id:target.id,
      shared_song_id:song.id,
      added_by:session.user.id
    });

    if(error){
      if(error.code==='23505')setNotice('This song is already in that folder.');
      else setNotice(error.message);
      return;
    }

    setPublicFolderSongs(items=>[...items,{
      folder_id:target.id,
      shared_song_id:song.id,
      added_by:session.user.id
    }]);
    setNotice(`Added "${song.title||song.filename}" to ${target.name}.`);
  }

  async function removePublicSongFromFolder(song,folderId){
    if(!session?.user?.id){
      setNotice('Please sign in to remove songs.');
      return;
    }

    const {error}=await supabase.from('public_folder_songs')
      .delete()
      .eq('folder_id',folderId)
      .eq('shared_song_id',song.id);

    if(error){
      setNotice(error.message);
      return;
    }

    setPublicFolderSongs(items=>items.filter(
      item=>!(item.folder_id===folderId&&item.shared_song_id===song.id)
    ));
    setNotice('Song removed from public folder.');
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
    if(current&&ids.includes(current.id)){setCurrent(null);setUrl('');setPlaying(false)}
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



  const visible=useMemo(()=>{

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

      if(folder.startsWith('folder:')){
        const folderId=folder.slice(7);
        const selectedFolder=folders.find(f=>f.id===folderId);

        if(selectedFolder?.is_public){
          return publicFolderSongs.some(link=>
            link.folder_id===folderId&&link.shared_song_id===s.id
          );
        }

        return !s._isPublic&&s.folder_id===folderId;
      }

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

  },[songs,publicSongs,publicFolderSongs,folders,folder,search,sort,playlists,recentIds]);



  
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



  if(!supabase)return <main className="setup"><div className="brand"><Music2/><h1>Isai Mazhai</h1><p>இசை மழை</p></div><h2>Connect your Supabase project</h2><p>Create <code>.env.local</code> in the project root and add your project URL and publishable key.</p><pre>VITE_SUPABASE_URL=https://YOUR_PROJECT.supabase.co<br/>VITE_SUPABASE_ANON_KEY=YOUR_PUBLISHABLE_KEY</pre><p>Then restart <code>npm run dev</code>.</p></main>;




  if(!session && guestBrowse) return (
    <main className="auth-page">
      <section className="auth-card" style={{maxWidth:760,width:'min(94vw,760px)'}}>
        <div className="auth-logo">
          <div className="auth-logo-icon"><Music2 size={28}/></div>
          <div><span>ISAI</span> <b>MAZHAI</b><small>GLOBAL MUSIC LIBRARY</small></div>
        </div>

        <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',gap:12,margin:'22px 0'}}>
          <div><p className="auth-eyebrow">OPEN TO EVERYONE</p><h1 style={{margin:0}}>Global Music</h1></div>
          <button type="button" onClick={()=>setGuestBrowse(false)}>Back to login</button>
        </div>

        <p className="auth-description">Browse and listen to music shared publicly by the Isai Mazhai community.</p>

        <div className="songlist" style={{maxHeight:'55vh',overflowY:'auto'}}>
          {publicSongs.map(song=>{
            const audioUrl=supabase.storage.from('public-music').getPublicUrl(song.storage_path).data.publicUrl;
            return (
              <div className="song" key={song.id} style={{display:'block',padding:14}}>
                <div className="songinfo">
                  <b>{song.title||song.filename}</b>
                  <small>{song.artist||'Unknown artist'}{song.album?` ? ${song.album}`:''}</small>
                </div>
                <audio controls preload="none" src={audioUrl} style={{width:'100%',marginTop:10}} />
              </div>
            );
          })}
          {!publicSongs.length&&<div className="empty"><Music2 size={38}/><h3>No public songs yet</h3><p>Publicly shared songs will appear here.</p></div>}
        </div>

        <p className="auth-description" style={{marginTop:18}}>Sign in to upload music or publish songs.</p>
        <button type="button" onClick={()=>setGuestBrowse(true)} style={{marginTop:12,width:"100%"}}>?? Browse Global Music without login</button>

        <button type="button" className="google-login" onClick={googleSignIn} disabled={busy}>Continue with Google</button>
      </section>
    </main>
  );

  if(!session)return (

    <main className="auth-page">

      <div className="auth-glow glow-one"></div><div className="auth-glow glow-two"></div>

      <div className="rain-decoration rain-one">♫</div><div className="rain-decoration rain-two">♪</div>

      <section className="auth-card">

        <div className="auth-logo"><div className="auth-logo-icon"><Music2 size={28}/></div><div><span>ISAI</span> <b>MAZHAI</b><small>YOUR PERSONAL MUSIC CLOUD</small></div></div>

        <div className="auth-art"><div className="art-circle circle-one"></div><div className="art-circle circle-two"></div><div className="art-note">♫</div><div className="art-wave"></div><div className="art-wave wave-two"></div></div>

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

        {notice&&<p className="notice">{notice}</p>}

        <div className="auth-divider"><span>SECURE SIGN IN</span></div>

        <p className="auth-bottom">Your personal collection, safely stored in the cloud.</p>

      </section>

      <footer className="auth-footer">இசை மழை · MADE FOR THE LOVE OF MUSIC</footer>

    </main>

  );



  return (

    <div className="app">

      <header>

        <div className="brand small"><Music2/><div><b>Isai Mazhai</b><small>இசை மழை</small></div></div>

        <div className="user"><span>{session.user.email}</span><button className="iconbtn" onClick={signOut} title="Sign out"><LogOut size={18}/></button></div>

      </header>



      <div className="layout">

        <aside className="sidebar">

          <button className={folder==='all'?'selected':''} onClick={()=>navigateLibraryFolder('all')}><Music2/> All songs <span>{songs.filter(s=>!s.deleted_at).length}</span></button>

          <button className="im-add-songs-nav" onClick={()=>setAddSongsOpen(v=>!v)}><Plus size={17}/> Add Songs</button>

          <button className={folder==='global'?'selected':''} onClick={()=>navigateLibraryFolder('global')}>
            ?? Global Music <span>{publicSongs.length}</span>
          </button>

          <button className={folder==='favorites'?'selected':''} onClick={()=>navigateLibraryFolder('favorites')}><Heart/> Favourites</button>

          <button className={folder==='recent'?'selected':''} onClick={()=>navigateLibraryFolder('recent')}><Clock/> Recently played</button>

          <button className={folder==='most'?'selected':''} onClick={()=>navigateLibraryFolder('most')}><ArrowUpDown/> Most played</button>

          <div className="sidehead">FOLDERS <button onClick={addFolder}><Plus size={16}/></button></div>

          {folders.map(f=>{
            const count=f.is_public
      ? publicFolderSongs.filter(link=>link.folder_id===f.id).length
      : songs.filter(song=>!song.deleted_at&&song.folder_id===f.id).length;
            return <button key={f.id} className={folder===`folder:${f.id}`?'selected':''} onClick={()=>navigateLibraryFolder(`folder:${f.id}`)}>
              {f.name}<span className="folder-song-count">{count}</span>
            </button>;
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
                            <small>{item.status} · {(item.file.size / 1048576).toFixed(2)} MB</small>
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
                    Open Zip folder downloader ↗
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

              <option value="newest">Newest first</option><option value="az">Title A–Z</option><option value="za">Title Z–A</option><option value="plays">Most played</option>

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

            <button onClick={startSmartMix}>Smart DJ</button>

            <input id="im-backup-file" type="file" accept=".json,application/json" style={{display:'none'}} onChange={restoreLibraryBackup}/>

            <button onClick={()=>document.getElementById('im-backup-file')?.click()} disabled={backupBusy}>Restore backup</button>

            <button onClick={exportLibraryBackup} disabled={backupBusy}>

              {backupBusy?'Working...':'Export backup'}

            </button>

            {current&&<button onClick={downloadCurrentSong}>Download current song</button>}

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
                    {s.artist||s.filename}{s.album?` ? ${s.album}`:''}
                    {folder==='all'&&!s._isPublic&&(
                      <span className="song-folder-label">
                        {' ? '}{folders.find(f=>f.id===s.folder_id)?.name||'Unfiled'}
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

                    {(!s._isPublic||folder==='global')&&(
                      <button className="iconbtn" title="Song options" onClick={()=>setMenuSong(menuSong===s.id?null:s.id)}>
                        <MoreHorizontal size={18}/>
                      </button>
                    )}

                    {menuSong===s.id&&(

                      <div className="song-actions">

                        {s._isPublic&&session&&(
                          <button onClick={()=>{addPublicSongToFolder(s);setMenuSong(null);}}>
                            Add to public folder
                          </button>
                        )}

                        {s._isPublic&&folder.startsWith('folder:')&&session&&folders.find(f=>f.id===folder.slice(7))?.is_public&&(
                          <button onClick={()=>{removePublicSongFromFolder(s,folder.slice(7));setMenuSong(null);}}>
                            Remove from this public folder
                          </button>
                        )}

                        {!s._isPublic&&(<button onClick={()=>{preloadedRef.current=null;setSmartQueue(items=>[s,...items]);setMenuSong(null)}}>Play next</button>)}
                        <button onClick={()=>{preloadedRef.current=null;setSmartQueue(items=>[...items,s]);setMenuSong(null)}}>Add to queue</button>
                        <button onClick={()=>{publishSongToGlobal(s);setMenuSong(null)}}>?? Publish to Global Music</button>
                        <button onClick={()=>openSongEdit(s)}><FileEdit size={15}/> Edit details, notes & lyrics</button>

                        {playlists.length ? playlists.map(p=>(

                          <button key={p.id} onClick={()=>{
                            if(s._isPublic){
                              togglePublicSongInPlaylist(s,p,(p.shared_song_ids||[]).includes(s.id));
                            }else{
                              addSongToPlaylist(s,p,(p.song_ids||[]).includes(s.id));
                            }
                            setMenuSong(null);
                          }}>
                            {(s._isPublic?(p.shared_song_ids||[]).includes(s.id):(p.song_ids||[]).includes(s.id))
                              ?'Remove from playlist: ':'Add to playlist: '}{p.name}
                          </button>

                        )) : (

                          <button onClick={()=>setNotice('Create a playlist using the New playlist box in the sidebar.')}>

                            No playlists yet — create one in the sidebar

                          </button>

                        )}

                        {folders.map(f=><button key={f.id} onClick={()=>{addFolderToSong(s,f.id);setMenuSong(null)}}>Move to folder: {f.name}</button>)}

                        <button onClick={()=>{setMenuSong(null);setDialog({type:'deleteSong',song:s})}}><Trash2 size={15}/> Move to Recently Deleted</button>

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



      {queueOpen&&<div className="im-queue-panel">
        <div className="im-queue-head">
          <b>Up next ({smartQueue.length})</b>
          <span>
            <button className="im-q-btn" onClick={()=>{setSmartQueue([]);preloadedRef.current=null}}>Clear</button>
            <button className="im-q-btn" onClick={()=>setQueueOpen(false)}>?</button>
          </span>
        </div>
        {smartQueue.length?<ol className="im-queue-list">
          {smartQueue.map((q,i)=>{
            const s=songs.find(x=>x.id===q.id)||q;
            return <li key={q.id+'-'+i}>
              <button className="im-q-title" onClick={()=>{setSmartQueue(items=>items.filter((_,n)=>n!==i));preloadedRef.current=null;playSong(s)}}>{s.title||s.filename}</button>
              <button className="im-q-x" title="Remove" onClick={()=>{setSmartQueue(items=>items.filter((_,n)=>n!==i));preloadedRef.current=null}}>?</button>
            </li>;
          })}
        </ol>:<p className="im-queue-empty">Queue empty. Use Add to queue from the song menu.</p>}
      </div>}

      {current&&<footer className="player player-advanced">

        <div className="player-main">

          <div className="songinfo player-song">

            <b>{current.title}</b>

            <small>{current.artist||current.filename}</small>

          </div>



          <div className="controls">

            <button className={shuffle?'player-active':''} title="Shuffle" onClick={()=>{preloadedRef.current=null;setShuffle(v=>!v)}}>⇄</button>

            <button title="Previous" onClick={()=>playStep(-1)}><SkipBack/></button>

            <button className="play" title={playing?'Pause':'Play'} onClick={()=>{

              if(playing){audio.current?.pause();setPlaying(false)}

              else{audio.current?.play().catch(()=>setPlaying(false));setPlaying(true)}

            }}>{playing?<Pause/>:<Play/>}</button>

            <button title="Next" onClick={()=>playStep(1)}><SkipForward/></button>

            <button className={repeatMode!=='off'?'player-active':''} title={`Repeat: ${repeatMode}`} onClick={()=>{

              setRepeatMode(v=>v==='off'?'all':v==='all'?'one':'off');

            }}>{repeatMode==='one'?'↻1':'↻'}</button>

          </div>



          <div className="player-timeline">

            <span>{formatTime(currentTime)}</span>

            <input aria-label="Seek song" type="range" min="0" max={duration||0}

              step="0.1" value={Math.min(currentTime,duration||0)}

              onChange={e=>{

                const t=Number(e.target.value);

                setCurrentTime(t);

                if(audio.current) audio.current.currentTime=t;

              }}/>

            <span>{formatTime(duration)}</span>

          </div>

        </div>



                  



<div className="player-tools">
          <button className={queueOpen?'player-active':''} title="Up next" onClick={()=>setQueueOpen(v=>!v)}>Queue{smartQueue.length?` (${smartQueue.length})`:''}</button>
          <button type="button" className="eq-open-button settings-open-button" onClick={()=>setSettingsOpen(true)}>⚙ Settings</button>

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

            {abA!==null?`A ${formatTime(abA)}${abB!==null?` – B ${formatTime(abB)}`:''}`:'A-B off'}

          </span>



          



          



          <button title={muted?'Unmute':'Mute'} onClick={()=>setMuted(v=>!v)}>

            {muted?'Unmute':'Mute'}

          </button>

          <input className="volume-slider" aria-label="Volume" type="range"

            min="0" max="1" step="0.01" value={muted?0:volume}

            onChange={e=>{setVolume(Number(e.target.value));setMuted(false)}}/>

        </div>



    {!current&&<button type="button" className="eq-open-button settings-open-button" onClick={()=>setSettingsOpen(true)}>⚙ Settings</button>}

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

    <>

      <audio crossOrigin="anonymous" preload="auto" className="player-audio"

        ref={el=>{

          audioA.current=el;

          if(el && activeDeckRef.current===0)audio.current=el;

        }}

        onPlayCapture={()=>audioContextRef.current?.resume().catch(()=>{})}

        onPlay={()=>{if(audioA.current===audio.current)setPlaying(true)}}

        onPause={()=>{if(audioA.current===audio.current)setPlaying(false)}}

        onEnded={()=>{if(audioA.current===audio.current)handleSongEnded()}}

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

        onLoadedMetadata={e=>{

          if(e.currentTarget===audio.current)setDuration(e.currentTarget.duration||0);

        }}

        onDurationChange={e=>{

          if(e.currentTarget===audio.current)setDuration(e.currentTarget.duration||0);

        }}

        onTimeUpdate={handleAudioProgress}/>

    </>

      </footer>}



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
              <option value="public">Public ? anyone can access</option>
              <option value="private">Private ? only me</option>
            </select>

            <div className="modal-buttons"><button onClick={()=>setDialog(null)}>Cancel</button><button className="primary" onClick={saveFolder}>Create</button></div>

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



