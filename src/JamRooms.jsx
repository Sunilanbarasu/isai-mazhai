import React, {useEffect, useMemo, useRef, useState} from 'react';
import {DoorOpen, Plus, Radio, Users, X, Play, Pause, SkipForward, Trash2} from 'lucide-react';
import './JamRooms.css';

async function sha256(value){
  const bytes = new TextEncoder().encode(value);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest)).map(x=>x.toString(16).padStart(2,'0')).join('');
}

export default function JamRooms({supabase, session, songs=[], onPlay, onPause}){
  const [open,setOpen]=useState(false);
  const [room,setRoom]=useState(null);
  const [queue,setQueue]=useState([]);
  const [members,setMembers]=useState([]);
  const [name,setName]=useState('');
  const [password,setPassword]=useState('');
  const [roomCode,setRoomCode]=useState('');
  const [notice,setNotice]=useState('');
  const [busy,setBusy]=useState(false);
  const [selected,setSelected]=useState('');
  const [currentQueueId,setCurrentQueueId]=useState(null);
  const channelRef=useRef(null);
  const latestRef=useRef({songs,onPlay,onPause});
  latestRef.current={songs,onPlay,onPause};

  const available=useMemo(()=>songs.filter(s=>s&&s.id),[songs]);

  async function refreshRoom(roomId){
    const [q,m]=await Promise.all([
      supabase.from('jam_room_queue').select('*').eq('room_id',roomId).order('position'),
      supabase.from('jam_room_members').select('user_id,role,joined_at').eq('room_id',roomId).order('joined_at')
    ]);
    if(q.error)setNotice(q.error.message); else setQueue(q.data||[]);
    if(m.error)setNotice(m.error.message); else setMembers(m.data||[]);
  }

  useEffect(()=>{
    if(!room?.id)return;
    let active=true;
    const channel=supabase.channel('jam-room-'+room.id)
      .on('postgres_changes',{event:'*',schema:'public',table:'jam_room_queue',filter:'room_id=eq.'+room.id},()=>{if(active)refreshRoom(room.id);})
      .on('postgres_changes',{event:'*',schema:'public',table:'jam_room_members',filter:'room_id=eq.'+room.id},()=>{if(active)refreshRoom(room.id);})
      .on('broadcast',{event:'play'},({payload})=>{
        const song=latestRef.current.songs.find(s=>s.id===payload?.songId);
        if(song){setCurrentQueueId(payload.queueId||null);latestRef.current.onPlay?.(song);}
      })
      .on('broadcast',{event:'pause'},()=>latestRef.current.onPause?.())
      .subscribe();
    channelRef.current=channel;
    refreshRoom(room.id);
    return ()=>{active=false;channelRef.current=null;supabase.removeChannel(channel);};
  },[room?.id]);



  async function createRoom(){
    if(!session?.user?.id||!name.trim()||!password)return;
    setBusy(true);setNotice('');
    try{
      const passwordHash=await sha256(password);
      const {data,error}=await supabase.rpc('create_jam_room',{p_name:name.trim(),p_password_hash:passwordHash});
      if(error)throw error;
      const created=Array.isArray(data)?data[0]:data;
      if(!created?.id)throw new Error('Room could not be created. Check the Jam Rooms SQL migration.');
      setRoom(created);setRoomCode(created.room_code||'');setName('');setPassword('');
      setNotice('Room created. Share the room code and password with your friends.');
    }catch(e){setNotice(e.message||'Could not create room.');}
    finally{setBusy(false);}
  }

  async function joinRoom(){
    if(!session?.user?.id||!roomCode.trim()||!password)return;
    setBusy(true);setNotice('');
    try{
      const passwordHash=await sha256(password);
      const {data,error}=await supabase.rpc('join_jam_room',{p_room_code:roomCode.trim().toUpperCase(),p_password_hash:passwordHash});
      if(error)throw error;
      const joined=Array.isArray(data)?data[0]:data;
      if(!joined?.id)throw new Error('Room not found or password is incorrect.');
      setRoom(joined);setPassword('');
      setNotice('Joined the Jam Room.');
    }catch(e){setNotice(e.message||'Could not join room.');}
    finally{setBusy(false);}
  }

  async function addSelected(){
    const song=available.find(s=>s.id===selected);
    if(!room||!song)return;
    const position=queue.reduce((n,x)=>Math.max(n,Number(x.position)||0),0)+1;
    const {error}=await supabase.from('jam_room_queue').insert({
      room_id:room.id,song_id:song.id,title:song.title||song.filename||'Untitled',
      artist:song.artist||'',position,added_by:session.user.id
    });
    if(error)setNotice(error.message);else setSelected('');
  }

  async function playQueueItem(item){
    const song=available.find(s=>s.id===item.song_id);
    if(!song){setNotice('This song is no longer available in Global Music.');return;}
    setCurrentQueueId(item.id);
    onPlay?.(song);
    await channelRef.current?.send({
      type:'broadcast',event:'play',payload:{songId:item.song_id,queueId:item.id}
    });
  }

  async function pauseTogether(){
    onPause?.();
    await channelRef.current?.send({type:'broadcast',event:'pause',payload:{}});
  }

  async function playNext(){
    const index=queue.findIndex(x=>x.id===currentQueueId);
    const next=queue[index+1]||queue[0];
    if(next)await playQueueItem(next);
  }

  async function removeQueueItem(item){
    const {error}=await supabase.from('jam_room_queue').delete().eq('id',item.id).eq('room_id',room.id);
    if(error)setNotice(error.message);
  }

  async function leaveRoom(){
    if(!room)return;
    const {error}=await supabase.from('jam_room_members').delete().eq('room_id',room.id).eq('user_id',session.user.id);
    if(error){setNotice(error.message);return;}
    setRoom(null);setQueue([]);setMembers([]);setCurrentQueueId(null);setNotice('You left the Jam Room.');
  }

  async function closeRoom(){
    if(!room||room.created_by!==session.user.id)return;
    const {error}=await supabase.from('jam_rooms').update({closed:true}).eq('id',room.id);
    if(error){setNotice(error.message);return;}
    const {error:membersError}=await supabase.from('jam_room_members').delete().eq('room_id',room.id);
    if(membersError){setNotice('Room closed, but member cleanup failed: '+membersError.message);return;}
    setRoom(null);setQueue([]);setMembers([]);setCurrentQueueId(null);
    setNotice('Jam Room closed. All members have been disconnected.');
  }

  async function removeMember(userId){
    if(!isHost||userId===session.user.id)return;
    const {error}=await supabase.from('jam_room_members').delete().eq('room_id',room.id).eq('user_id',userId);
    if(error)setNotice(error.message);
    else setMembers(items=>items.filter(m=>m.user_id!==userId));
  }

  const isHost=room?.created_by===session?.user?.id;

  return <>
    <button type="button" className="jam-open-button" onClick={()=>setOpen(true)}><Radio size={16}/> Jam Rooms</button>
    {open&&<div className="jam-backdrop" onClick={()=>setOpen(false)}>
      <section className="jam-panel" onClick={e=>e.stopPropagation()}>
        <header className="jam-header"><div><h2><Radio size={20}/> Jam Rooms</h2><p>Listen to Global Music together in real time</p></div><button onClick={()=>setOpen(false)} aria-label="Close"><X/></button></header>
        {!session?<p className="jam-notice">Sign in to create or join a Jam Room.</p>:!room?<div className="jam-entry-grid">
          <form onSubmit={e=>{e.preventDefault();createRoom();}} className="jam-card">
            <h3><Plus size={17}/> Create a room</h3>
            <input value={name} onChange={e=>setName(e.target.value)} placeholder="Room name" maxLength={60} required/>
            <input type="password" value={password} onChange={e=>setPassword(e.target.value)} placeholder="Room password" minLength={4} required/>
            <button className="jam-primary" disabled={busy}>Create Jam Room</button>
          </form>
          <form onSubmit={e=>{e.preventDefault();joinRoom();}} className="jam-card">
            <h3><DoorOpen size={17}/> Join a room</h3>
            <input value={roomCode} onChange={e=>setRoomCode(e.target.value.toUpperCase())} placeholder="Room code" maxLength={12} required/>
            <input type="password" value={password} onChange={e=>setPassword(e.target.value)} placeholder="Room password" required/>
            <button className="jam-primary" disabled={busy}>Join Jam Room</button>
          </form>
        </div>:<div className="jam-room-content">
          <div className="jam-room-summary"><div><span>ROOM CODE</span><strong>{room.room_code||roomCode}</strong><small>{room.name}</small></div><div className="jam-member-count"><Users size={17}/>{members.length} members</div></div>
          <div className="jam-room-controls"><button onClick={()=>currentQueueId?pauseTogether():queue[0]&&playQueueItem(queue[0])}><Pause size={16}/> Pause together</button><button onClick={playNext}><SkipForward size={16}/> Next</button></div>
          <div className="jam-add-song"><select value={selected} onChange={e=>setSelected(e.target.value)}><option value="">Add a Global Music song…</option>{available.map(s=><option key={s.id} value={s.id}>{s.title||s.filename}{s.artist?' — '+s.artist:''}</option>)}</select><button onClick={addSelected} disabled={!selected}><Plus size={16}/> Add</button></div>
          <h3>Shared queue ({queue.length})</h3>
          <div className="jam-queue">{queue.map((item,i)=><div key={item.id} className={currentQueueId===item.id?'active':''}><button className="jam-queue-play" onClick={()=>playQueueItem(item)}><Play size={15}/></button><span><b>{i+1}. {item.title}</b><small>{item.artist||'Unknown artist'}</small></span><button className="jam-remove" onClick={()=>removeQueueItem(item)} title="Remove from queue"><Trash2 size={15}/></button></div>)}{!queue.length&&<p>No songs yet. Add songs from Global Music.</p>}</div>
          <div className="jam-members"><h3>Members</h3>{members.map(m=><span key={m.user_id}>{m.user_id===room.created_by?'Host':'Member'} · {m.user_id.slice(0,8)}{isHost&&m.user_id!==session.user.id&&<button type="button" className="jam-kick" title="Remove member" onClick={()=>removeMember(m.user_id)}>×</button>}</span>)}</div>
          <footer><button onClick={leaveRoom}>Leave room</button>{isHost&&<button className="jam-danger" onClick={closeRoom}>Close room</button>}</footer>
        </div>}
        {notice&&<p className="jam-notice">{notice}</p>}
      </section>
    </div>}
  </>;
}
