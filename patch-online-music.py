from pathlib import Path

p = Path("src/JamRooms.jsx")
s = p.read_text(encoding="utf-8-sig")

patches = [
(
"  const [search,setSearch]=useState('');",
"""  const [search,setSearch]=useState('');
  const [musicTab,setMusicTab]=useState('global');
  const [onlineQuery,setOnlineQuery]=useState('');
  const [onlineTracks,setOnlineTracks]=useState([]);
  const [onlineBusy,setOnlineBusy]=useState(false);
  const [onlineError,setOnlineError]=useState('');
  const [playingOnlineId,setPlayingOnlineId]=useState(null);
  const onlineAudio=useRef(null);"""
),
(
"""  const filtered=useMemo(()=>songs.filter(s=>
    `${s.title||''} ${s.artist||''}`.toLowerCase().includes(search.toLowerCase())
  ).slice(0,30),[songs,search]);""",
"""  const filtered=useMemo(()=>songs.filter(s=>
    `${s.title||''} ${s.artist||''}`.toLowerCase().includes(search.toLowerCase())
  ).slice(0,30),[songs,search]);

  async function searchOnline(query=onlineQuery){
    const term=query.trim();
    if(!term){setOnlineError('Enter a song, artist or genre to explore.');return;}
    setOnlineBusy(true);
    setOnlineError('');
    setOnlineTracks([]);
    try{
      const bases=[
        'https://discoveryprovider.audius.co/v1',
        'https://api.audius.co/v1'
      ];
      let tracks=null;
      let lastError=null;
      for(const base of bases){
        try{
          const url=`${base}/tracks/search?query=${encodeURIComponent(term)}&limit=24&app_name=isai_mazhai`;
          const response=await fetch(url,{headers:{Accept:'application/json'}});
          if(!response.ok)throw new Error(`Audius returned ${response.status}`);
          const json=await response.json();
          if(!Array.isArray(json.data))throw new Error('Unexpected Audius response');
          tracks=json.data.map(track=>({...track,_audiusBase:base}));
          break;
        }catch(error){lastError=error;}
      }
      if(!tracks)throw lastError||new Error('Audius is unavailable right now.');
      setOnlineTracks(tracks);
      if(!tracks.length)setOnlineError('No tracks found. Try another search.');
    }catch(error){
      setOnlineError(error.message||'Could not connect to Audius. Please try again.');
    }finally{
      setOnlineBusy(false);
    }
  }

  async function playOnline(track){
    if(!track?.id)return;
    const audioElement=onlineAudio.current;
    if(!audioElement)return;
    try{
      if(playingOnlineId===track.id&&!audioElement.paused){
        audioElement.pause();
        setPlayingOnlineId(null);
        return;
      }
      const base=track._audiusBase||'https://discoveryprovider.audius.co/v1';
      audioElement.pause();
      audioElement.src=`${base}/tracks/${encodeURIComponent(track.id)}/stream?app_name=isai_mazhai`;
      audioElement.load();
      await audioElement.play();
      setPlayingOnlineId(track.id);
      audioElement.onended=()=>setPlayingOnlineId(null);
      audioElement.onerror=()=>{setPlayingOnlineId(null);setOnlineError('This track could not be streamed. Try another track.');};
    }catch(error){
      setPlayingOnlineId(null);
      setOnlineError('Playback failed. This track may not be streamable in your region.');
    }
  }"""
),
(
"""            <div className="jam-search-wrap"><span>⌕</span><input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Search songs or artists..."/></div>
            <div className="jam-search-results">
              {filtered.map(song=>{
                const added=queue.some(item=>item.id===song.id);
                return <div className="jam-search-track" key={song.id}>
                  <div className="jam-search-art">♫</div>
                  <div className="jam-search-info"><strong>{song.title}</strong><small>{song.artist||'Unknown artist'}</small></div>
                  <button disabled={added} onClick={()=>addSong(song)}>{added?'✓':'＋'}</button>
                </div>;
              })}
              {!filtered.length&&<div className="jam-empty-inline">No matching Global Music tracks.</div>}
            </div>
            <div className="jam-add-foot">♪ Only Global Music tracks can be shared</div>""",
"""            <div className="jam-music-tabs">
              <button className={musicTab==='global'?'active':''} onClick={()=>setMusicTab('global')}>Your Global Music</button>
              <button className={musicTab==='online'?'active':''} onClick={()=>setMusicTab('online')}>🌐 Online Music</button>
            </div>

            {musicTab==='global'&&<>
              <div className="jam-search-wrap"><span>⌕</span><input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Search songs or artists..."/></div>
              <div className="jam-search-results">
                {filtered.map(song=>{
                  const added=queue.some(item=>item.id===song.id);
                  return <div className="jam-search-track" key={song.id}>
                    <div className="jam-search-art">♫</div>
                    <div className="jam-search-info"><strong>{song.title}</strong><small>{song.artist||'Unknown artist'}</small></div>
                    <button disabled={added} onClick={()=>addSong(song)}>{added?'✓':'＋'}</button>
                  </div>;
                })}
                {!filtered.length&&<div className="jam-empty-inline">No matching Global Music tracks.</div>}
              </div>
              <div className="jam-add-foot">♪ Only Global Music tracks can be shared in the room queue</div>
            </>}

            {musicTab==='online'&&<div className="jam-online-music">
              <div className="jam-online-intro"><strong>Explore independent music</strong><span>Search tracks from Audius and preview them here.</span></div>
              <div className="jam-search-wrap"><span>⌕</span><input value={onlineQuery} onChange={e=>setOnlineQuery(e.target.value)} onKeyDown={e=>{if(e.key==='Enter')searchOnline();}} placeholder="Search artist, song or genre..."/></div>
              <button className="jam-online-search" disabled={onlineBusy} onClick={()=>searchOnline()}>{onlineBusy?'Searching...':'Explore music ↗'}</button>
              {onlineError&&<div className="jam-online-error">{onlineError}</div>}
              <div className="jam-search-results">
                {onlineTracks.map((track,i)=>{
                  const art=track.artwork?.['150x150']||track.artwork?.['480x480'];
                  const duration=track.duration?`${Math.floor(track.duration/60)}:${String(track.duration%60).padStart(2,'0')}`:'Online track';
                  return <div className="jam-online-track" key={track.id}>
                    {art?<img src={art} alt="" loading="lazy"/>:<div className="jam-search-art">♫</div>}
                    <div className="jam-search-info"><strong>{track.title||'Untitled track'}</strong><small>{track.user?.name||'Audius artist'} · {duration}</small></div>
                    <button title="Preview track" onClick={()=>playOnline(track)}>{playingOnlineId===track.id?'Ⅱ':'▶'}</button>
                  </div>;
                })}
                {!onlineTracks.length&&!onlineBusy&&!onlineError&&<div className="jam-empty"><span>♫</span><strong>Find your next favourite</strong><p>Try searching lofi, Tamil, electronic, jazz or an artist.</p></div>}
              </div>
              <audio ref={onlineAudio} className="jam-online-audio" preload="none"/>
              <div className="jam-add-foot">Powered by Audius · Independent artists · Preview only</div>
            </div>}"""
)
]

for old,new in patches:
    count=s.count(old)
    if count!=1:
        raise SystemExit(f"Patch stopped: expected one match, found {count} for: {old[:90]!r}")
    s=s.replace(old,new,1)

p.write_text(s,encoding="utf-8")
print("Audius Online Music tab added.")
print("Global Music tab and existing Jam Room queue preserved.")
print("Online previews use a separate audio element.")
