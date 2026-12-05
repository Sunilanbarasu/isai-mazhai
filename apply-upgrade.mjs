import fs from "node:fs";

const file = "src/main.jsx";
let s = fs.readFileSync(file, "utf8");

function replaceOnce(oldText, newText, label) {
  const first = s.indexOf(oldText);
  if (first < 0) { console.log("Skipped unmatched patch: " + label); return; }
  if (s.indexOf(oldText, first + oldText.length) >= 0)
    throw new Error("Patch anchor is not unique: " + label);
  s = s.replace(oldText, newText);
}

replaceOnce(
  "  const [recentIds,setRecentIds]=useState([]);",
  `  const [recentIds,setRecentIds]=useState([]);
  const [diaryEntries,setDiaryEntries]=useState([]);
  const [diaryText,setDiaryText]=useState('');
  const [diaryMood,setDiaryMood]=useState('Peaceful');
  const [backupBusy,setBackupBusy]=useState(false);
  const backupInput=useRef(null);
  const sleepFadeRef=useRef(null);`,
  "feature states"
);

replaceOnce(
  `  useEffect(()=>()=> {
    if(sleepTimerRef.current) clearTimeout(sleepTimerRef.current);
  },[]);`,
  `  useEffect(()=>()=> {
    if(sleepTimerRef.current) clearTimeout(sleepTimerRef.current);
    if(sleepFadeRef.current) clearInterval(sleepFadeRef.current);
  },[]);`,
  "timer cleanup"
);

replaceOnce(
  `  useEffect(()=>{
    if(session)loadLibrary();
    else{setSongs([]);setFolders([]);setPlaylists([])}
  },[session]);`,
  `  useEffect(()=>{
    if(session){
      loadLibrary();
      loadDiary();
    } else {
      setSongs([]);
      setFolders([]);
      setPlaylists([]);
      setDiaryEntries([]);
    }
  },[session]);`,
  "session diary loading"
);

replaceOnce(
  `    await supabase.from('songs').update({
      play_count:(song.play_count||0)+1,last_played_at:new Date().toISOString()
    }).eq('id',song.id);`,
  `    const playedAt=new Date().toISOString();
    await supabase.from('songs').update({
      play_count:(song.play_count||0)+1,last_played_at:playedAt
    }).eq('id',song.id);
    const historyResult=await supabase.from('listening_history').insert({
      user_id:session.user.id,
      song_id:song.id,
      played_at:playedAt,
      listened_seconds:0
    });
    if(historyResult.error) setNotice(historyResult.error.message);`,
  "listening history recording"
);

replaceOnce(
  `  function startSleepTimer(minutes){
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
  }`,
  `  function startSleepTimer(minutes){
    setSleepMinutes(minutes);
    if(sleepTimerRef.current) clearTimeout(sleepTimerRef.current);
    if(sleepFadeRef.current) clearInterval(sleepFadeRef.current);
    if(minutes>0){
      const fadeStart=Math.max(0,minutes*60*1000-30000);
      sleepFadeRef.current=setTimeout(()=>{
        const startVolume=audio.current?.volume ?? volume;
        const started=Date.now();
        sleepFadeRef.current=setInterval(()=>{
          const progress=Math.min(1,(Date.now()-started)/30000);
          if(audio.current) audio.current.volume=Math.max(0,startVolume*(1-progress));
          if(progress>=1){
            clearInterval(sleepFadeRef.current);
            sleepFadeRef.current=null;
          }
        },500);
      },fadeStart);
      sleepTimerRef.current=setTimeout(()=>{
        if(sleepFadeRef.current) clearInterval(sleepFadeRef.current);
        sleepFadeRef.current=null;
        if(audio.current){
          audio.current.pause();
          audio.current.volume=muted?0:volume;
        }
        setPlaying(false);
        setSleepMinutes(0);
        setNotice('Sleep timer finished. Volume faded out.');
      },minutes*60*1000);
    }
  }

  async function loadDiary(){
    if(!session)return;
    const {data,error}=await supabase.from('music_diary')
      .select('*').order('created_at',{ascending:false}).limit(100);
    if(error)setNotice(error.message);
    else setDiaryEntries(data||[]);
  }

  async function saveDiary(){
    const entry=diaryText.trim();
    if(!entry)return;
    const {error}=await supabase.from('music_diary').insert({
      user_id:session.user.id,
      song_id:current?.id||null,
      entry,
      mood:diaryMood
    });
    if(error){setNotice(error.message);return}
    setDiaryText('');
    await loadDiary();
    setNotice('Music memory saved.');
  }

  async function exportLibraryBackup(){
    setBackupBusy(true);
    try{
      const [s,f,p,d]=await Promise.all([
        supabase.from('songs').select('*'),
        supabase.from('folders').select('*'),
        supabase.from('playlists').select('*'),
        supabase.from('music_diary').select('*')
      ]);
      const error=s.error||f.error||p.error||d.error;
      if(error)throw error;
      const backupData={
        app:'Isai Mazhai',
        version:1,
        exported_at:new Date().toISOString(),
        user_id:session.user.id,
        songs:s.data||[],
        folders:f.data||[],
        playlists:p.data||[],
        music_diary:d.data||[]
      };
      const blob=new Blob([JSON.stringify(backupData,null,2)],{type:'application/json'});
      const link=document.createElement('a');
      const objectUrl=URL.createObjectURL(blob);
      link.href=objectUrl;
      link.download='isai-mazhai-backup-'+new Date().toISOString().slice(0,10)+'.json';
      link.click();
      URL.revokeObjectURL(objectUrl);
      setNotice('Library backup exported. Audio files remain in cloud storage.');
    }catch(error){setNotice('Backup failed: '+error.message)}
    finally{setBackupBusy(false)}
  }

  async function restoreLibraryBackup(file){
    if(!file||!session)return;
    setBackupBusy(true);
    try{
      const data=JSON.parse(await file.text());
      if(data.app!=='Isai Mazhai'||data.version!==1)
        throw new Error('This is not a supported Isai Mazhai backup.');
      if(data.user_id!==session.user.id)
        throw new Error('This backup belongs to a different account.');
      for(const key of ['songs','folders','playlists','music_diary']){
        if(data[key]!==undefined&&!Array.isArray(data[key]))
          throw new Error('Invalid backup section: '+key);
      }
      for(const key of ['folders','songs','playlists','music_diary']){
        const rows=(data[key]||[]).map(row=>({...row,user_id:session.user.id}));
        if(!rows.length)continue;
        const {error}=await supabase.from(key).upsert(rows,{onConflict:'id'});
        if(error)throw error;
      }
      await loadLibrary();
      await loadDiary();
      setNotice('Backup metadata restored. Original cloud audio files must still exist.');
    }catch(error){setNotice('Restore failed: '+error.message)}
    finally{setBackupBusy(false)}
  }

  async function downloadCurrentSong(){
    if(!current)return;
    try{
      const {data,error}=await supabase.storage.from('music')
        .createSignedUrl(current.storage_path,300);
      if(error)throw error;
      const response=await fetch(data.signedUrl);
      if(!response.ok)throw new Error('Could not download audio.');
      const blob=await response.blob();
      const objectUrl=URL.createObjectURL(blob);
      const link=document.createElement('a');
      link.href=objectUrl;
      link.download=current.filename||((current.title||'song')+'.mp3');
      link.click();
      setTimeout(()=>URL.revokeObjectURL(objectUrl),1500);
      setNotice('Song downloaded to this device.');
    }catch(error){setNotice('Download failed: '+error.message)}
  }

  function startSmartMix(){
    const candidates=songs.filter(song=>!song.deleted_at&&song.id!==current?.id);
    if(!candidates.length){
      if(current)playSong(current);
      else setNotice('Add more songs to create a Smart Mix.');
      return;
    }
    const pool=candidates.filter(song=>song.favorite||song.play_count>0);
    const source=pool.length?pool:candidates;
    const chosen=source[Math.floor(Math.random()*source.length)];
    setShuffle(true);
    playSong(chosen);
    setNotice('Smart Mix started.');
  }`,
  "sleep fade, diary, backup and Smart Mix functions"
);

replaceOnce(
  `          <div className="songlist">`,
  `          <div className="im-feature-strip">
            <button onClick={()=>setDialog({type:'diary'})}>Music diary</button>
            <button onClick={startSmartMix}>Smart Mix</button>
            <button onClick={exportLibraryBackup} disabled={backupBusy}>
              {backupBusy?'Working...':'Export backup'}
            </button>
            <button onClick={()=>backupInput.current?.click()} disabled={backupBusy}>
              Restore backup
            </button>
            <input ref={backupInput} hidden type="file" accept=".json,application/json"
              onChange={e=>{if(e.target.files?.[0])restoreLibraryBackup(e.target.files[0]);e.target.value=''}}/>
            {current&&<button onClick={downloadCurrentSong}>Download current song</button>}
          </div>

          <div className="songlist">`,
  "feature toolbar"
);

replaceOnce(
  `          {dialog.type==='folder'&&<>`,
  `          {dialog.type==='diary'&&<>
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

          {dialog.type==='folder'&&<>`,
  "music diary dialog"
);

fs.writeFileSync(file,s,"utf8");
console.log("Consolidated Isai Mazhai source changes applied.");




