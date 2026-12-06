import React,{useEffect,useMemo,useRef,useState} from 'react';
import { ArrowRight, ArrowUpRight, Disc3, LogIn, Music2, Sparkles, Users, X } from 'lucide-react';
import { cleanTrackTitle } from './utils/metadata.js';
import { clampParticleCount, useMotion } from './utils/motion.js';
import { BrandLogo } from './UiKit.jsx';

export default function JamRooms({supabase,session,songs,audio,current,playing,onPlaySong,onClose}) {
  const motion = useMotion();
  const [confetti,setConfetti]=useState([]);
  const prevMembersRef=useRef(new Set());
  const membersReadyRef=useRef(false);
  const [room,setRoom]=useState(null);
  const [code,setCode]=useState('');
  const [createPassword,setCreatePassword]=useState('');
  const [joinPassword,setJoinPassword]=useState('');
  const [name,setName]=useState('My Jam Room');
  const [queue,setQueue]=useState([]);
  const [search,setSearch]=useState('');
  const [message,setMessage]=useState('');
  const [busy,setBusy]=useState(false);
  const [members,setMembers]=useState([]);
  const [reactions,setReactions]=useState([]);
  const [chatOpen,setChatOpen]=useState(false);
  const [chatMessages,setChatMessages]=useState([]);
  const [chatInput,setChatInput]=useState('');
  const [unreadChat,setUnreadChat]=useState(0);
  const reactionTimersRef=useRef(new Set());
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

  function triggerJoinConfetti(){
    if(motion.isOff)return;
    const count=clampParticleCount(motion.isExtreme?32:14,motion.effective,motion.isMobile);
    if(count<=0)return;
    const palette=['#FFB84D','#39D7E8','#7C5CFF','#34D399','#FB7185'];
    const burst=Array.from({length:count},(_,idx)=>({
      id:`c-${Date.now()}-${idx}`,
      x:18+Math.round(Math.random()*64),
      dx:`${Math.round((Math.random()-0.5)*140)}px`,
      dy:`${Math.round(-70-Math.random()*110)}px`,
      rot:`${Math.round((Math.random()-0.5)*540)}deg`,
      color:palette[idx%palette.length]
    }));
    setConfetti(burst);
    const t=setTimeout(()=>{
      reactionTimersRef.current.delete(t);
      setConfetti([]);
    },1500);
    reactionTimersRef.current.add(t);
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
      if(!active)return;
      const nextList=[...unique.values()];
      const nextIds=new Set(nextList.map(m=>m.user_id));
      if(membersReadyRef.current){
        const hasNew=nextList.some(m=>!prevMembersRef.current.has(m.user_id)&&m.user_id!==session?.user?.id);
        if(hasNew)triggerJoinConfetti();
      }else if(nextIds.size>0){
        membersReadyRef.current=true;
      }
      prevMembersRef.current=nextIds;
      setMembers(nextList);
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
        setChatMessages([]);
        setMessage('The host closed this room.');
      }
      if(payload.type==='reaction'&&payload.emoji){
        spawnReactionBurst(payload.emoji,payload.sender||'Listener');
      }
      if(payload.type==='chat'&&payload.text){
        setChatMessages(prev=>[...prev.slice(-49),{
          id:payload.id||String(Date.now()),
          sender:payload.sender||'Listener',
          text:payload.text,
          ts:payload.ts||new Date().toISOString()
        }]);
        setChatOpen(isOpen=>{
          if(!isOpen)setUnreadChat(c=>c+1);
          return isOpen;
        });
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
      membersReadyRef.current=false;
      prevMembersRef.current=new Set();
      channel.current=null;
      reactionTimersRef.current.forEach(t=>clearTimeout(t));
      reactionTimersRef.current.clear();
      supabase.removeChannel(ch);
    };
  },[room?.id]);

  function spawnReactionBurst(emoji,sender='You'){
    const id=`${Date.now()}-${Math.random().toString(36).slice(2,6)}`;
    const left=14+Math.round(Math.random()*72);
    setReactions(prev=>[...prev.slice(-14),{id,emoji,sender,left}]);
    const timer=setTimeout(()=>{
      reactionTimersRef.current.delete(timer);
      setReactions(prev=>prev.filter(r=>r.id!==id));
    },1800);
    reactionTimersRef.current.add(timer);
  }

  async function sendReaction(emoji){
    spawnReactionBurst(emoji,displayName);
    if(channel.current&&ready.current){
      await channel.current.send({
        type:'broadcast',
        event:'jam',
        payload:{type:'reaction',emoji,sender:displayName}
      }).catch(()=>{});
    }
  }

  async function sendChatMessage(e){
    e.preventDefault();
    const clean=chatInput.trim();
    if(!clean)return;
    const item={
      id:`${Date.now()}-${Math.random().toString(36).slice(2,6)}`,
      sender:displayName,
      text:clean,
      ts:new Date().toISOString()
    };
    setChatMessages(prev=>[...prev.slice(-49),item]);
    setChatInput('');
    if(channel.current&&ready.current){
      await channel.current.send({
        type:'broadcast',
        event:'jam',
        payload:{type:'chat',...item}
      }).catch(()=>{});
    }
  }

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
    triggerJoinConfetti();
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
    triggerJoinConfetti();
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
    <section className={`jam-panel ${playing&&!motion.isOff?'is-playing':''}`}>
      <div className="jam-orb jam-orb-one"/>
      <div className="jam-orb jam-orb-two"/>

      <header className="jam-header">
        <div className="jam-brand">
          <BrandLogo size={50} playing={playing&&!motion.isOff}/>
          <div>
            <small>ISAI MAZHAI PRESENTS</small>
            <h2>Jam <span>Studio</span></h2>
            <p>Your music. Your people. One vibe.</p>
          </div>
        </div>
        <button className="jam-close" onClick={onClose} aria-label="Close Jam Studio"><X size={18}/></button>
      </header>

      <div className="jam-body">
      {!room ? <>
        <div className="jam-welcome">
          <div className={`jam-equalizer ${playing?'is-playing':'is-idle'}`} aria-hidden="true">
            {Array.from({length:28},(_,i)=><i key={i} style={{'--bar':`${8+(i*17)%28}px`,'--delay':`${(i%9)*-.13}s`}}/>)}
          </div>
          <span className="jam-live-label"><i/> CREATE YOUR LISTENING PARTY</span>
          <h3>Music is better <span>together.</span></h3>
          <p>Create a private room or join your friends with a room code.</p>
        </div>

        <div className="jam-entry-grid">
          <div className="jam-entry-card jam-create-card">
            <div className="jam-entry-icon"><Sparkles size={20}/></div>
            <span className="jam-card-kicker">YOUR ROOM, YOUR RULES</span>
            <h3>Create a room</h3>
            <p>Start a listening party and invite your friends.</p>
            <label>ROOM NAME</label>
            <input value={name} onChange={e=>setName(e.target.value)} placeholder="My Jam Room" maxLength={60}/>
            <label>CREATE PASSWORD</label>
            <input type="password" autoComplete="new-password" value={createPassword} onChange={e=>setCreatePassword(e.target.value)} placeholder="At least 4 characters"/>
            <button className="jam-primary" disabled={busy} onClick={createRoom}>
              <span>{busy?'Creating...':'Create your room'}</span> <ArrowUpRight size={17}/>
            </button>
          </div>

          <div className="jam-entry-card jam-join-card">
            <div className="jam-entry-icon"><Users size={20}/></div>
            <span className="jam-card-kicker">YOUR FRIENDS ARE WAITING</span>
            <h3>Join a room</h3>
            <p>Enter the room code shared by your friend.</p>
            <label>ROOM CODE</label>
            <input value={code} onChange={e=>setCode(e.target.value.toUpperCase())} placeholder="e.g. 88CC176B" maxLength={20}/>
            <label>JOIN PASSWORD</label>
            <input type="password" autoComplete="current-password" value={joinPassword} onChange={e=>setJoinPassword(e.target.value)} placeholder="Enter room password"/>
            <button className="jam-secondary" disabled={busy} onClick={joinRoom}>
              <span>{busy?'Joining...':'Join the party'}</span> <LogIn size={17}/>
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
                  <div className={`jam-avatar im-jam-pulse-ring ${playing&&!motion.isOff?'is-beat-bob':''} jam-avatar-${i%5}`} style={{'--bob-delay':`${i*90}ms`}}>{initials(member.name)}</div>
                  <div className="jam-member-info">
                    <strong>{member.name||'Listener'}{member.user_id===session?.user?.id?' (You)':''}</strong>
                    <small>{member.is_host?'Room host':'Listening together'}</small>
                  </div>
                  {member.is_host&&<span className="jam-host-tag">HOST ★</span>}
                  <span className="jam-online-dot"/>
                </div>)}
                {!members.length&&<p className="jam-empty-inline">Connecting your crew...</p>}
              </div>
              <div className="im-jam-reactions-bar" aria-label="Emoji reactions">
                {['🔥','❤️','🌧️','🎵','👏'].map(em=>(
                  <button key={em} type="button" className="im-jam-react-btn" onClick={()=>sendReaction(em)} title={`React with ${em}`}>
                    {em}
                  </button>
                ))}
                <button
                  type="button"
                  className={`im-jam-chat-toggle ${chatOpen?'is-active':''}`}
                  onClick={()=>{setChatOpen(v=>!v);setUnreadChat(0);}}
                >
                  Chat {unreadChat>0&&!chatOpen?`(${unreadChat})`:''}
                </button>
              </div>
            </section>

            {chatOpen&&(
              <section className="jam-section im-jam-chat-drawer" aria-label="Room live chat">
                <div className="jam-section-heading">
                  <div><span className="jam-section-kicker">LIVE CHAT</span><h3>Room chatter</h3></div>
                  <button type="button" onClick={()=>setChatOpen(false)} aria-label="Close chat">×</button>
                </div>
                <div className="im-jam-chat-list">
                  {chatMessages.map(m=>(
                    <div key={m.id} className="im-jam-chat-msg">
                      <b>{m.sender}</b>
                      <span>{m.text}</span>
                    </div>
                  ))}
                  {!chatMessages.length&&<p className="jam-empty-inline">Say hi to everyone listening with you!</p>}
                </div>
                <form className="im-jam-chat-form" onSubmit={sendChatMessage}>
                  <input
                    value={chatInput}
                    onChange={e=>setChatInput(e.target.value)}
                    placeholder="Send a message..."
                    maxLength={240}
                  />
                  <button type="submit" disabled={!chatInput.trim()}>Send</button>
                </form>
              </section>
            )}

            <section className="jam-section">
              <div className="jam-section-heading">
                <div><span className="jam-section-kicker">UP NEXT</span><h3>Shared queue</h3></div>
                <span className="jam-count">{queue.length} tracks</span>
              </div>
              <div className="jam-queue">
                {queue.map((song,i)=>{
                  const cleaned=cleanTrackTitle(song.title||song.filename,song.artist||'',song.album||'');
                  return <div className="jam-track" key={song.id+'-'+i}>
                    <div className="jam-track-number">{String(i+1).padStart(2,'0')}</div>
                    <div className="jam-track-art">♫</div>
                    <div className="jam-track-info"><strong>{cleaned.title}</strong>{cleaned.artist&&<small>{cleaned.artist}</small>}</div>
                    <button className="jam-track-play" onClick={()=>playNext(i,false)} title="Play without removing from queue">▶</button>
                    {isHost&&<button className="jam-track-next" onClick={()=>playNext(i,true)} title="Play and advance queue">↗</button>}
                  </div>;
                })}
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
            

            <>
              <div className="jam-search-wrap"><span>⌕</span><input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Search songs or artists..."/></div>
              <div className="jam-search-results">
                {filtered.map(song=>{
                  const added=queue.some(item=>item.id===song.id);
                  const cleaned=cleanTrackTitle(song.title||song.filename,song.artist||'',song.album||'');
                  return <div className="jam-search-track" key={song.id}>
                    <div className="jam-search-art">♫</div>
                    <div className="jam-search-info"><strong>{cleaned.title}</strong>{cleaned.artist&&<small>{cleaned.artist}</small>}</div>
                    <button disabled={added} onClick={()=>addSong(song)}>{added?'✓':'＋'}</button>
                  </div>;
                })}
                {!filtered.length&&<div className="jam-empty-inline">No matching Global Music tracks.</div>}
              </div>
              <div className="jam-add-foot">♪ Only Global Music tracks can be shared in the room queue</div>
            </>

            </aside>
        </div>
      </>}

      {confetti.length>0&&(
        <div className="im-jam-confetti-layer" aria-hidden="true">
          {confetti.map(c=>(
            <span
              key={c.id}
              className="im-confetti-piece"
              style={{left:`${c.x}%`,background:c.color,'--cdx':c.dx,'--cdy':c.dy,'--crot':c.rot}}
            />
          ))}
        </div>
      )}
      {reactions.length>0&&(
        <div className="im-jam-burst-layer" aria-hidden="true">
          {reactions.map(r=>(
            <div key={r.id} className="im-jam-burst-item" style={{left:`${r.left}%`}}>
              <span>{r.emoji}</span>
              <small>{r.sender}</small>
            </div>
          ))}
        </div>
      )}
      {message&&<div className="jam-message" role="status">{message}<button onClick={()=>setMessage('')}>×</button></div>}
      <footer className="jam-footer"><span>♫</span> ISAI MAZHAI <i>•</i> LISTEN TOGETHER, FEEL TOGETHER</footer>
      </div>
    </section>
  </div>;
}
