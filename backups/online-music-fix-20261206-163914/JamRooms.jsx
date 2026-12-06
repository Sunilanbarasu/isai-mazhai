import React,{useEffect,useMemo,useRef,useState} from 'react';

export default function JamRooms({supabase,session,songs,audio,current,playing,onPlaySong,onClose}) {
  const [room,setRoom]=useState(null);
  const [code,setCode]=useState('');
  const [createPassword,setCreatePassword]=useState('');
  const [joinPassword,setJoinPassword]=useState('');
  const [name,setName]=useState('My Jam Room');
  const [queue,setQueue]=useState([]);
  const [search,setSearch]=useState('');
  const [musicTab,setMusicTab]=useState('global');
  const [onlineQuery,setOnlineQuery]=useState('');
  const [onlineTracks,setOnlineTracks]=useState([]);
  const [onlineBusy,setOnlineBusy]=useState(false);
  const [onlineError,setOnlineError]=useState('');
  const [playingOnlineId,setPlayingOnlineId]=useState(null);
  const onlineAudio=useRef(null);
  const [message,setMessage]=useState('');
  const [busy,setBusy]=useState(false);
  const [members,setMembers]=useState([]);
  const channel=useRef(null);
  const ready=useRef(false);
  const isHost=room?.host_id===session?.user?.id;

  const displayName =
    session?.user?.user_metadata?.full_name ||
    session?.user?.user_metadata?.name ||
    session?.user?.email?.split('@')[0] ||
    'Listener';

  const filtered=useMemo(()=>songs.filter(s=>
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
  }

  useEffect(()=>{
    if(!room?.id)return;
    let active=true;
    const ch=supabase.channel('jam:'+room.id,{
      config:{
        private:true,
        broadcast:{self:false},
        presence:{key:session?.user?.id||`guest-${Date.now()}`}
      }
    });
    channel.current=ch;

    const syncMembers=()=>{
      const state=ch.presenceState();
      const all=Object.values(state).flat();
      const unique=new Map();
      all.forEach(member=>{
        if(member?.user_id)unique.set(member.user_id,member);
      });
      if(active)setMembers([...unique.values()]);
    };

    ch.on('presence',{event:'sync'},syncMembers);
    ch.on('broadcast',{event:'jam'},({payload})=>{
      if(!active||!payload)return;
      if(payload.type==='queue')setQueue(payload.queue||[]);
      if(payload.type==='play'){
        const song=songs.find(s=>s.id===payload.songId);
        if(song)onPlaySong(song);
      }
      if(payload.type==='pause')audio.current?.pause();
      if(payload.type==='resume')audio.current?.play().catch(()=>{});
      if(payload.type==='close'){
        setRoom(null);
        setQueue([]);
        setMembers([]);
        setMessage('The host closed this room.');
      }
    }).subscribe(async status=>{
      if(status==='SUBSCRIBED'){
        ready.current=true;
        await ch.track({
          user_id:session?.user?.id||'guest',
          name:displayName,
          is_host:room.host_id===session?.user?.id,
          joined_at:new Date().toISOString()
        });
        syncMembers();
      }
      if(status==='CHANNEL_ERROR'||status==='TIMED_OUT'){
        setMessage('Room connection failed. Check your Supabase Realtime settings.');
      }
    });

    supabase.rpc('get_jam_room_queue',{p_room_id:room.id}).then(({data,error})=>{
      if(active&&!error)setQueue(Array.isArray(data)?data:[]);
    });

    return ()=>{
      active=false;
      ready.current=false;
      channel.current=null;
      supabase.removeChannel(ch);
    };
  },[room?.id]);

  async function send(payload){
    if(!channel.current||!ready.current){
      setMessage('Connecting to the room. Try again in a moment.');
      return;
    }
    await channel.current.send({type:'broadcast',event:'jam',payload});
  }

  async function createRoom(){
    if(createPassword.trim().length<4){
      setMessage('Create password must be at least 4 characters.');
      return;
    }
    setBusy(true);
    setMessage('');
    const {data,error}=await supabase.rpc('create_jam_room',{
      p_name:name.trim()||'My Jam Room',
      p_password:createPassword
    });
    setBusy(false);
    if(error){setMessage(error.message);return;}
    setCreatePassword('');
    setRoom(Array.isArray(data)?data[0]:data);
  }

  async function joinRoom(){
    if(!code.trim()||!joinPassword.trim()){
      setMessage('Enter both room code and join password.');
      return;
    }
    setBusy(true);
    setMessage('');
    const {data,error}=await supabase.rpc('join_jam_room',{
      p_code:code.trim().toUpperCase(),
      p_password:joinPassword
    });
    setBusy(false);
    if(error){setMessage(error.message);return;}
    setJoinPassword('');
    setRoom(Array.isArray(data)?data[0]:data);
  }

  async function updateQueue(next){
    setQueue(next);
    const {error}=await supabase.rpc('set_jam_room_queue',{
      p_room_id:room.id,p_queue:next
    });
    if(error){setMessage(error.message);return;}
    await send({type:'queue',queue:next});
  }

  async function addSong(song){
    if(queue.some(item=>item.id===song.id)){
      setMessage('This song is already in the shared queue.');
      return;
    }
    await updateQueue([...queue,{
      id:song.id,title:song.title,artist:song.artist
    }]);
    setMessage('Added to the shared queue!');
  }

  async function playNext(index=0,removeFromQueue=true){
    const item=queue[index];
    if(!item)return;
    const song=songs.find(s=>s.id===item.id);
    if(!song){
      setMessage('This song is no longer in Global Music.');
      return;
    }
    await onPlaySong(song);
    await send({type:'play',songId:song.id});
    if(removeFromQueue)await updateQueue(queue.slice(index+1));
  }

  async function leaveRoom(){
    if(!room)return;
    const {error}=await supabase.rpc('leave_jam_room',{p_room_id:room.id});
    if(error){setMessage(error.message);return;}
    setRoom(null);
    setQueue([]);
    setMembers([]);
  }

  async function closeRoom(){
    await send({type:'close'});
    const {error}=await supabase.rpc('close_jam_room',{p_room_id:room.id});
    if(error){setMessage(error.message);return;}
    setRoom(null);
    setQueue([]);
    setMembers([]);
  }

  function copyCode(){
    navigator.clipboard?.writeText(room.room_code)
      .then(()=>setMessage('Room code copied!'))
      .catch(()=>setMessage('Could not copy the room code.'));
  }

  const initials=(value='Listener')=>value.trim().split(/\s+/).slice(0,2).map(v=>v[0]).join('').toUpperCase();

  return <div className="jam-overlay" onMouseDown={e=>{if(e.target===e.currentTarget)onClose();}}>
    <section className="jam-panel">
      <div className="jam-orb jam-orb-one"/>
      <div className="jam-orb jam-orb-two"/>

      <header className="jam-header">
        <div className="jam-brand">
          <div className="jam-brand-icon"><span>♫</span></div>
          <div>
            <small>ISAI MAZHAI PRESENTS</small>
            <h2>Jam <span>Studio</span></h2>
            <p>Your music. Your people. One vibe.</p>
          </div>
        </div>
        <button className="jam-close" onClick={onClose} aria-label="Close Jam Studio">✕</button>
      </header>

      {!room ? <>
        <div className="jam-welcome">
          <div className="jam-equalizer" aria-hidden="true">
            {Array.from({length:28},(_,i)=><i key={i} style={{'--bar':`${8+(i*17)%28}px`,'--delay':`${(i%9)*-.13}s`}}/>)}
          </div>
          <span className="jam-live-label"><i/> CREATE YOUR LISTENING PARTY</span>
          <h3>Music is better <span>together.</span></h3>
          <p>Create a private room or join your friends with a room code.</p>
        </div>

        <div className="jam-entry-grid">
          <div className="jam-entry-card jam-create-card">
            <div className="jam-entry-icon">✦</div>
            <span className="jam-card-kicker">YOUR ROOM, YOUR RULES</span>
            <h3>Create a room</h3>
            <p>Start a listening party and invite your friends.</p>
            <label>ROOM NAME</label>
            <input value={name} onChange={e=>setName(e.target.value)} placeholder="My Jam Room" maxLength={60}/>
            <label>CREATE PASSWORD</label>
            <input type="password" autoComplete="new-password" value={createPassword} onChange={e=>setCreatePassword(e.target.value)} placeholder="At least 4 characters"/>
            <button className="jam-primary" disabled={busy} onClick={createRoom}>
              {busy?'Creating...':'Create your room'} <span>↗</span>
            </button>
          </div>

          <div className="jam-entry-card jam-join-card">
            <div className="jam-entry-icon">⌁</div>
            <span className="jam-card-kicker">YOUR FRIENDS ARE WAITING</span>
            <h3>Join a room</h3>
            <p>Enter the room code shared by your friend.</p>
            <label>ROOM CODE</label>
            <input value={code} onChange={e=>setCode(e.target.value.toUpperCase())} placeholder="e.g. 88CC176B" maxLength={20}/>
            <label>JOIN PASSWORD</label>
            <input type="password" autoComplete="current-password" value={joinPassword} onChange={e=>setJoinPassword(e.target.value)} placeholder="Enter room password"/>
            <button className="jam-secondary" disabled={busy} onClick={joinRoom}>
              {busy?'Joining...':'Join the party'} <span>→</span>
            </button>
          </div>
        </div>
      </> : <>
        <div className="jam-room-banner">
          <div>
            <span className="jam-live-label"><i/> LIVE LISTENING ROOM</span>
            <h3>{room.room_name||'Your Jam Room'}</h3>
            <p>Share the code and bring your people together.</p>
          </div>
          <div className="jam-room-code">
            <small>ROOM CODE</small>
            <strong>{room.room_code}</strong>
            <button onClick={copyCode}>Copy ↗</button>
          </div>
        </div>

        <div className="jam-room-layout">
          <div className="jam-room-main">
            <section className="jam-section jam-members">
              <div className="jam-section-heading">
                <div><span className="jam-section-kicker">THE CREW</span><h3>Who's in the room?</h3></div>
                <span className="jam-count">{members.length} online</span>
              </div>
              <div className="jam-member-list">
                {members.map((member,i)=><div className="jam-member" key={member.user_id}>
                  <div className={`jam-avatar jam-avatar-${i%5}`}>{initials(member.name)}</div>
                  <div className="jam-member-info">
                    <strong>{member.name||'Listener'}{member.user_id===session?.user?.id?' (You)':''}</strong>
                    <small>{member.is_host?'Room host':'Listening together'}</small>
                  </div>
                  {member.is_host&&<span className="jam-host-tag">HOST ★</span>}
                  <span className="jam-online-dot"/>
                </div>)}
                {!members.length&&<p className="jam-empty-inline">Connecting your crew...</p>}
              </div>
            </section>

            <section className="jam-section">
              <div className="jam-section-heading">
                <div><span className="jam-section-kicker">UP NEXT</span><h3>Shared queue</h3></div>
                <span className="jam-count">{queue.length} tracks</span>
              </div>
              <div className="jam-queue">
                {queue.map((song,i)=><div className="jam-track" key={song.id+'-'+i}>
                  <div className="jam-track-number">{String(i+1).padStart(2,'0')}</div>
                  <div className="jam-track-art">♫</div>
                  <div className="jam-track-info"><strong>{song.title}</strong><small>{song.artist||'Unknown artist'}</small></div>
                  <button className="jam-track-play" onClick={()=>playNext(i,false)} title="Play without removing from queue">▶</button>
                  {isHost&&<button className="jam-track-next" onClick={()=>playNext(i,true)} title="Play and advance queue">↗</button>}
                </div>)}
                {!queue.length&&<div className="jam-empty"><span>♫</span><strong>Your queue is waiting</strong><p>Add some Global Music tracks below to start the vibe.</p></div>}
              </div>
            </section>

            <section className="jam-section jam-controls-section">
              <span className="jam-section-kicker">ROOM CONTROLS</span>
              <div className="jam-controls">
                <button onClick={()=>{audio.current?.pause();send({type:'pause'});}}>Ⅱ Pause</button>
                <button onClick={()=>{audio.current?.play().catch(()=>{});send({type:'resume'});}}>▶ Resume</button>
                <button disabled={!queue.length} onClick={()=>playNext(0,true)}>Next track ↗</button>
                {isHost&&<button className="jam-close-room" onClick={closeRoom}>Close room</button>}
                {!isHost&&<button className="jam-close-room" onClick={leaveRoom}>Leave room</button>}
              </div>
            </section>
          </div>

          <aside className="jam-add-panel">
            <span className="jam-section-kicker">PICK THE VIBE</span>
            <h3>Add Global Music</h3>
            <p>Find a track and drop it into the shared queue.</p>
            <div className="jam-music-tabs">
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
            </div>}
          </aside>
        </div>
      </>}

      {message&&<div className="jam-message" role="status">{message}<button onClick={()=>setMessage('')}>×</button></div>}
      <footer className="jam-footer"><span>♫</span> ISAI MAZHAI <i>•</i> LISTEN TOGETHER, FEEL TOGETHER</footer>
    </section>
  </div>;
}
