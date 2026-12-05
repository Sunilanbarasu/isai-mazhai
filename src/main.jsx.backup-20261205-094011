import React, {useEffect, useMemo, useRef, useState} from 'react';
import {createRoot} from 'react-dom/client';
import {createClient} from '@supabase/supabase-js';
import JSZip from 'jszip';
import {Cloud, CloudUpload, FolderPlus, Heart, LogOut, Music2, Pause, Play, Plus, Search, SkipBack, SkipForward, Trash2, Upload, X} from 'lucide-react';
import './style.css';

const env = import.meta.env;
const supabase = env.VITE_SUPABASE_URL && env.VITE_SUPABASE_ANON_KEY ? createClient(env.VITE_SUPABASE_URL, env.VITE_SUPABASE_ANON_KEY) : null;
const audioTypes = new Set(['mp3','m4a','aac','wav','flac','ogg','opus']);
const extOf = n => (n.split('.').pop() || '').toLowerCase();
const titleOf = n => n.replace(/\.[^.]+$/,'').replace(/[_-]+/g,' ').trim();

function App(){
 const [session,setSession]=useState(null),[email,setEmail]=useState(''),[password,setPassword]=useState(''),[authMode,setAuthMode]=useState('signin'),[notice,setNotice]=useState('');
 const [songs,setSongs]=useState([]),[folders,setFolders]=useState([]),[playlists,setPlaylists]=useState([]),[folder,setFolder]=useState('all'),[search,setSearch]=useState(''),[current,setCurrent]=useState(null),[playing,setPlaying]=useState(false),[url,setUrl]=useState(''),[busy,setBusy]=useState(false),[playlistName,setPlaylistName]=useState('');
 const audio=useRef(null); const fileInput=useRef(null); const zipInput=useRef(null);
 useEffect(()=>{if(!supabase)return;supabase.auth.getSession().then(({data})=>setSession(data.session));const {data:{subscription}}=supabase.auth.onAuthStateChange((_e,s)=>setSession(s));return()=>subscription.unsubscribe()},[]);
 useEffect(()=>{if(session)loadLibrary();else{setSongs([]);setFolders([]);setPlaylists([])}},[session]);
 async function loadLibrary(){setBusy(true);const [s,f,p]=await Promise.all([supabase.from('songs').select('*').order('created_at',{ascending:false}),supabase.from('folders').select('*').order('name'),supabase.from('playlists').select('*').order('created_at',{ascending:false})]);if(s.error||f.error||p.error)setNotice((s.error||f.error||p.error).message);else{setSongs(s.data||[]);setFolders(f.data||[]);setPlaylists(p.data||[])}setBusy(false)}
 async function auth(e){e.preventDefault();setNotice('');if(!supabase){setNotice('Add the Supabase URL and publishable key to .env.local first.');return}setBusy(true);let r;if(authMode==='signup')r=await supabase.auth.signUp({email,password});else r=await supabase.auth.signInWithPassword({email,password});setBusy(false);setNotice(r.error?.message || (authMode==='signup'?'Check your email for the confirmation link.':'Signed in.'))}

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


 async function resetPassword(){if(!email){setNotice('Enter your email address first.');return}const {error}=await supabase.auth.resetPasswordForEmail(email,{redirectTo:location.origin});setNotice(error?.message||'Password reset email requested. Check your inbox.')}
 async function signOut(){await supabase.auth.signOut();setCurrent(null);setPlaying(false);setUrl('')}
 async function uploadFiles(fileList){if(!session)return;const files=Array.from(fileList||[]).filter(f=>audioTypes.has(extOf(f.name)));if(!files.length){setNotice('No supported audio files found.');return}setBusy(true);let ok=0;for(const file of files){const id=crypto.randomUUID(),path=`${session.user.id}/${id}-${file.name.replace(/[^\w.() -]/g,'_')}`;const up=await supabase.storage.from('music').upload(path,file,{contentType:file.type||'application/octet-stream',upsert:false});if(up.error){setNotice(`Upload failed for ${file.name}: ${up.error.message}`);continue}const row={id,user_id:session.user.id,title:titleOf(file.name),artist:null,album:null,filename:file.name,duration:0,folder_id:folder==='all'?null:folder,storage_path:path,fingerprint:`${file.name}:${file.size}:${file.lastModified}`,favorite:false};const ins=await supabase.from('songs').insert(row);if(ins.error){await supabase.storage.from('music').remove([path]);setNotice(`Song record failed: ${ins.error.message}`)}else ok++}await loadLibrary();setBusy(false);setNotice(`${ok} of ${files.length} song(s) uploaded to your cloud library.`)}
 async function importZip(file){setBusy(true);try{const zip=await JSZip.loadAsync(file);const extracted=[];for(const entry of Object.values(zip.files)){if(entry.dir||!audioTypes.has(extOf(entry.name)))continue;const blob=await entry.async('blob');extracted.push(new File([blob],entry.name.split('/').pop(),{type:blob.type||'application/octet-stream'}))}await uploadFiles(extracted)}catch(e){setNotice(`Could not read ZIP: ${e.message}`);setBusy(false)}}
 async function playSong(song){if(!song)return;const {data,error}=await supabase.storage.from('music').createSignedUrl(song.storage_path,3600);if(error){setNotice(error.message);return}setCurrent(song);setUrl(data.signedUrl);setPlaying(true);setTimeout(()=>audio.current?.play().catch(()=>setPlaying(false)),50)}
 async function toggleFav(song){const {error}=await supabase.from('songs').update({favorite:!song.favorite}).eq('id',song.id);if(error)setNotice(error.message);else setSongs(v=>v.map(s=>s.id===song.id?{...s,favorite:!s.favorite}:s))}
 async function deleteSong(song){if(!confirm(`Delete ${song.filename} from your cloud library?`))return;const a=await supabase.storage.from('music').remove([song.storage_path]);const b=await supabase.from('songs').delete().eq('id',song.id);if(a.error||b.error)setNotice((a.error||b.error).message);else{setSongs(v=>v.filter(s=>s.id!==song.id));if(current?.id===song.id){setCurrent(null);setUrl('');setPlaying(false)}}}
 async function addFolder(){const name=prompt('Folder name');if(!name?.trim())return;const {error}=await supabase.from('folders').insert({user_id:session.user.id,name:name.trim()});if(error)setNotice(error.message);else loadLibrary()}
 async function addPlaylist(){if(!playlistName.trim())return;const {error}=await supabase.from('playlists').insert({user_id:session.user.id,name:playlistName.trim(),song_ids:[]});if(error)setNotice(error.message);else{setPlaylistName('');loadLibrary()}}
 const visible=useMemo(()=>songs.filter(s=>(folder==='all'||(folder==='favorites'?s.favorite:folder==='unfiled'?!s.folder_id:s.folder_id===folder))&&`${s.title} ${s.artist||''} ${s.filename}`.toLowerCase().includes(search.toLowerCase())),[songs,folder,search]);
 if(!supabase)return <main className="setup"><div className="brand"><Music2/><h1>Isai Mazhai</h1><p>இசை மழை</p></div><h2>Connect your Supabase project</h2><p>Create <code>.env.local</code> in the project root and add your project URL and publishable key.</p><pre>VITE_SUPABASE_URL=https://YOUR_PROJECT.supabase.co<br/>VITE_SUPABASE_ANON_KEY=YOUR_PUBLISHABLE_KEY</pre><p>Then restart <code>npm run dev</code>.</p></main>;
 

if(!session)return (
 <main className="auth-page">
  <div className="auth-glow glow-one"></div>
  <div className="auth-glow glow-two"></div>
  <div className="rain-decoration rain-one">♪</div>
  <div className="rain-decoration rain-two">♫</div>
  <div className="rain-decoration rain-three">♪</div>

  <section className="auth-card">
   <div className="auth-logo">
    <div className="auth-logo-icon"><Music2 size={28}/></div>
    <div><span>ISAI</span> <b>MAZHAI</b><small>YOUR PERSONAL MUSIC CLOUD</small></div>
   </div>

   <div className="auth-art">
    <div className="art-circle circle-one"></div>
    <div className="art-circle circle-two"></div>
    <div className="art-note">♫</div>
    <div className="art-wave"></div>
    <div className="art-wave wave-two"></div>
   </div>

   <p className="auth-eyebrow">WELCOME TO YOUR MUSIC WORLD</p>
   <h1>Every song.<br/><span>Every emotion.</span></h1>
   <p className="auth-description">
    Your music, your memories, your space.
    Listen to your favourite songs wherever life takes you.
   </p>

   <button type="button" className="google-login" disabled={busy} onClick={googleSignIn}>
    <svg viewBox="0 0 48 48" width="22" height="22" aria-hidden="true">
     <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/>
     <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.73 7.18l7.63 5.92c4.45-4.12 7.14-10.18 7.14-17.57z"/>
     <path fill="#FBBC05" d="M10.53 28.59A14.4 14.4 0 0 1 9.75 24c0-1.59.27-3.13.76-4.59l-7.98-6.19A23.9 23.9 0 0 0 0 24c0 3.88.93 7.56 2.56 10.78l7.97-6.19z"/>
     <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.9-5.88l-7.63-5.92c-2.12 1.42-4.83 2.27-8.27 2.27-6.26 0-11.57-4.22-13.46-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/>
    </svg>
    <span>{busy ? 'Connecting...' : 'Continue with Google'}</span>
   </button>

   {notice && <p className="notice">{notice}</p>}

   <div className="auth-divider"><span>SECURE SIGN IN</span></div>
   <p className="auth-bottom">Your personal collection, safely stored in the cloud.</p>
  </section>

  <footer className="auth-footer">இசை மழை · MADE FOR THE LOVE OF MUSIC</footer>

  {false && (
   <div className="email-login-hidden">
 <h3>Email sign in</h3>
 <form onSubmit={auth}>
  <h2>{authMode==='signup'?'Create your account':'Email and password'}</h2>
  <label>Email<input type="email" value={email} onChange={e=>setEmail(e.target.value)} required autoComplete="email"/></label>
  <label>Password<input type="password" value={password} onChange={e=>setPassword(e.target.value)} required minLength={8} autoComplete={authMode==='signup'?'new-password':'current-password'}/></label>
  <button className="primary" disabled={busy}>{busy?'Please wait...':authMode==='signup'?'Create account':'Sign in'}</button>
  <div className="authlinks">
   <button type="button" onClick={()=>setAuthMode(authMode==='signup'?'signin':'signup')}>{authMode==='signup'?'Already have an account? Sign in':'Create an account'}</button>
   <button type="button" onClick={resetPassword}>Forgot password?</button>
  </div>
 </form>
   </div>
  )}
 </main>
);

 return <div className="app"><header><div className="brand small"><Music2/><div><b>Isai Mazhai</b><small>இசை மழை</small></div></div><div className="user"><span>{session.user.email}</span><button className="iconbtn" onClick={signOut} title="Sign out"><LogOut size={18}/></button></div></header><div className="layout"><aside><button className={folder==='all'?'selected':''} onClick={()=>setFolder('all')}> <Music2/> All songs <span>{songs.length}</span></button><button className={folder==='favorites'?'selected':''} onClick={()=>setFolder('favorites')}><Heart/> Favourites</button><button className={folder==='unfiled'?'selected':''} onClick={()=>setFolder('unfiled')}><Cloud/> Unfiled</button><div className="sidehead">FOLDERS <button onClick={addFolder}><Plus size={16}/></button></div>{folders.map(f=><button key={f.id} className={folder===f.id?'selected':''} onClick={()=>setFolder(f.id)}>▰ {f.name}</button>)}<div className="sidehead">PLAYLISTS</div>{playlists.map(p=><div className="playlist" key={p.id}>{p.name}</div>)}<div className="newplaylist"><input placeholder="New playlist" value={playlistName} onChange={e=>setPlaylistName(e.target.value)}/><button onClick={addPlaylist}><Plus size={16}/></button></div></aside><section className="content"><div className="welcome"><div><p className="eyebrow">YOUR PERSONAL MUSIC CLOUD</p><h2>All your songs, in one place.</h2><p>Upload once. Access your library whenever you sign in.</p></div><div className="uploadactions"><button onClick={()=>fileInput.current.click()}><Upload size={17}/> Add songs</button><button className="primary" onClick={()=>zipInput.current.click()}><CloudUpload size={17}/> Import ZIP</button><input ref={fileInput} hidden type="file" multiple accept="audio/*,.m4a,.flac,.opus" onChange={e=>uploadFiles(e.target.files)}/><input ref={zipInput} hidden type="file" accept=".zip,application/zip" onChange={e=>e.target.files[0]&&importZip(e.target.files[0])}/></div></div>{notice&&<div className="notice">{notice}<button onClick={()=>setNotice('')}><X size={14}/></button></div>}<div className="toolbar"><div className="search"><Search size={17}/><input placeholder="Search songs or filenames" value={search} onChange={e=>setSearch(e.target.value)}/></div><span>{busy?'Working…':`${visible.length} songs`}</span></div><div className="songlist">{visible.map((s,i)=><div className={`song ${current?.id===s.id?'active':''}`} key={s.id}><button className="cover" onClick={()=>playSong(s)}>{current?.id===s.id&&playing?<Pause/>:<Play/>}</button><div className="songinfo"><b>{s.title}</b><small>{s.artist||s.filename}</small></div><button className={`iconbtn ${s.favorite?'liked':''}`} onClick={()=>toggleFav(s)} title="Favourite"><Heart size={18} fill={s.favorite?'currentColor':'none'}/></button><button className="iconbtn" onClick={()=>deleteSong(s)} title="Delete"><Trash2 size={17}/></button></div>)}{!visible.length&&<div className="empty"><Music2 size={38}/><h3>Your library is waiting</h3><p>Import a ZIP or add audio files to start listening.</p></div>}</div></section></div>{current&&<footer className="player"><div className="songinfo"><b>{current.title}</b><small>{current.filename}</small></div><div className="controls"><button onClick={()=>{const i=visible.findIndex(s=>s.id===current.id);playSong(visible[Math.max(0,i-1)])}}><SkipBack/></button><button className="play" onClick={()=>{if(playing){audio.current?.pause();setPlaying(false)}else{audio.current?.play();setPlaying(true)}}}>{playing?<Pause/>:<Play/>}</button><button onClick={()=>{const i=visible.findIndex(s=>s.id===current.id);playSong(visible[Math.min(visible.length-1,i+1)])}}><SkipForward/></button></div><audio ref={audio} src={url} onEnded={()=>setPlaying(false)} onPlay={()=>setPlaying(true)} onPause={()=>setPlaying(false)} controls/></footer>}</div>
}

createRoot(document.getElementById('root')).render(<App/>);
if('serviceWorker' in navigator && import.meta.env.PROD) window.addEventListener('load',()=>navigator.serviceWorker.register('/sw.js').catch(()=>{}));
