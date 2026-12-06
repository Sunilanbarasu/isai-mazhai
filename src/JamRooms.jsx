import React,{useEffect,useMemo,useRef,useState} from 'react';

export default function JamRooms({supabase,session,songs,audio,current,playing,onPlaySong,onClose}) {
  const [room,setRoom]=useState(null);
  const [code,setCode]=useState('');
  const [password,setPassword]=useState('');
  const [name,setName]=useState('My Jam Room');
  const [queue,setQueue]=useState([]);
  const [search,setSearch]=useState('');
  const [message,setMessage]=useState('');
  const [busy,setBusy]=useState(false);
  const channel=useRef(null);
  const ready=useRef(false);
  const isHost=room?.host_id===session?.user?.id;

  const filtered=useMemo(()=>songs.filter(s=>
    `${s.title||''} ${s.artist||''}`.toLowerCase().includes(search.toLowerCase())
  ).slice(0,30),[songs,search]);

  useEffect(()=>{
    if(!room?.id)return;
    let active=true;
    const ch=supabase.channel('jam:'+room.id,{config:{private:true,broadcast:{self:false}}});
    channel.current=ch;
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
        setRoom(null);setQueue([]);setMessage('Host closed the room.');
      }
    }).subscribe(status=>{
      if(status==='SUBSCRIBED')ready.current=true;
      if(status==='CHANNEL_ERROR'||status==='TIMED_OUT')setMessage('Room connection failed. Check Supabase SQL setup.');
    });
    supabase.rpc('get_jam_room_queue',{p_room_id:room.id}).then(({data,error})=>{
      if(active&&!error)setQueue(Array.isArray(data)?data:[]);
    });
    return ()=>{
      active=false;ready.current=false;channel.current=null;
      supabase.removeChannel(ch);
    };
  },[room?.id]);

  async function send(payload){
    if(!channel.current||!ready.current){
      setMessage('Connecting to room. Try again in a moment.');
      return;
    }
    await channel.current.send({type:'broadcast',event:'jam',payload});
  }

  async function createRoom(){
    if(password.trim().length<4){setMessage('Password must be at least 4 characters.');return;}
    setBusy(true);
    const {data,error}=await supabase.rpc('create_jam_room',{p_name:name,p_password:password});
    setBusy(false);
    if(error){setMessage(error.message);return;}
    setRoom(Array.isArray(data)?data[0]:data);
  }

  async function joinRoom(){
    if(!code.trim()||!password.trim()){setMessage('Enter room code and password.');return;}
    setBusy(true);
    const {data,error}=await supabase.rpc('join_jam_room',{
      p_code:code.trim().toUpperCase(),p_password:password
    });
    setBusy(false);
    if(error){setMessage(error.message);return;}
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
    await updateQueue([...queue,{id:song.id,title:song.title,artist:song.artist}]);
  }

  async function playNext(index=0,removeFromQueue=true){
    const item=queue[index];
    if(!item)return;
    const song=songs.find(s=>s.id===item.id);
    if(!song){setMessage('This song is no longer in Global Music.');return;}
    await onPlaySong(song);
    await send({type:'play',songId:song.id});
    if(removeFromQueue)await updateQueue(queue.slice(index+1));
  }

  async function leaveRoom(){
    if(!room)return;
    const {error}=await supabase.rpc('leave_jam_room',{p_room_id:room.id});
    if(error){setMessage(error.message);return;}
    setRoom(null);setQueue([]);
  }

  async function closeRoom(){
    await send({type:'close'});
    const {error}=await supabase.rpc('close_jam_room',{p_room_id:room.id});
    if(error){setMessage(error.message);return;}
    setRoom(null);setQueue([]);
  }

  return <div className="jam-overlay">
    <section className="jam-panel">
      <header className="jam-header">
        <div><small>LISTEN TOGETHER</small><h2>Jam Rooms</h2></div>
        <button onClick={onClose}>✕</button>
      </header>

      {!room ? <>
        <h3>Create a room</h3>
        <input value={name} onChange={e=>setName(e.target.value)} placeholder="Room name"/>
        <input type="password" value={password} onChange={e=>setPassword(e.target.value)} placeholder="Room password"/>
        <button disabled={busy} onClick={createRoom}>Create room</button>
        <div className="jam-separator">OR JOIN A ROOM</div>
        <input value={code} onChange={e=>setCode(e.target.value.toUpperCase())} placeholder="Room code"/>
        <input type="password" value={password} onChange={e=>setPassword(e.target.value)} placeholder="Room password"/>
        <button disabled={busy} onClick={joinRoom}>Join room</button>
      </> : <>
        <div className="jam-room-code">
          <small>SHARE THIS ROOM CODE</small>
          <strong>{room.room_code}</strong>
          <button onClick={()=>navigator.clipboard?.writeText(room.room_code)}>Copy</button>
        </div>
        <p>{isHost?'You are the room host':'You joined the room'}</p>
        <div className="jam-controls">
          <button onClick={()=>audio.current?.pause()}>Pause</button>
          <button onClick={()=>audio.current?.play().catch(()=>{})}>Resume</button>
          <button disabled={!queue.length} onClick={()=>playNext(0)}>Next</button>
          {isHost&&<button onClick={closeRoom}>Close room</button>}
          {!isHost&&<button onClick={leaveRoom}>Leave room</button>}
        </div>
        <h3>Shared queue ({queue.length})</h3>
        <div className="jam-list">
          {queue.map((s,i)=><div key={s.id+'-'+i}>
            <span>{s.title}</span><button onClick={()=>playNext(i,false)}>Play</button>
          </div>)}
          {!queue.length&&<p>No songs in the queue yet.</p>}
        </div>
        <h3>Add Global Music</h3>
        <input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Search songs"/>
        <div className="jam-list">
          {filtered.map(s=><div key={s.id}>
            <span>{s.title} – {s.artist||'Unknown'}</span>
            <button onClick={()=>addSong(s)}>＋ Add</button>
          </div>)}
        </div>
      </>}
      <p className="jam-message">{message}</p>
      <small>Only Global Music songs can be shared in Jam Rooms.</small>
    </section>
  </div>;
}
