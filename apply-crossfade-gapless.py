from pathlib import Path
from datetime import datetime
import shutil

p = Path("src/main.jsx")
s = p.read_text(encoding="utf-8-sig")

# Backup
stamp = datetime.now().strftime("%Y%m%d-%H%M%S")
backup = Path("backups") / f"crossfade-gapless-{stamp}"
backup.mkdir(parents=True, exist_ok=True)
shutil.copy2(p, backup / "main.jsx")
shutil.copy2("src/style.css", backup / "style.css")

def replace_once(old, new, label):
    global s
    if old not in s:
        raise SystemExit(f"PATCH STOPPED: Could not find {label}. Backup: {backup}")
    s = s.replace(old, new, 1)

# Dual audio decks and transition settings
replace_once(
"  const audio=useRef(null);",
"""  const audio=useRef(null);
  const audioA=useRef(null);
  const audioB=useRef(null);
  const activeDeckRef=useRef(0);
  const preloadedRef=useRef(null);
  const preloadingRef=useRef(false);
  const transitionRef=useRef(false);
  const [transitionMode,setTransitionMode]=useState('crossfade');
  const [crossfadeSeconds,setCrossfadeSeconds]=useState(4);""",
"audio refs"
)

# Apply volume and speed to both decks
replace_once(
"""  useEffect(()=>{
    if(audio.current){
      audio.current.volume=muted?0:volume;
      audio.current.playbackRate=speed;
    }
  },[volume,muted,speed]);""",
"""  useEffect(()=>{
    [audioA.current,audioB.current].forEach(player=>{
      if(player){
        player.volume=muted?0:volume;
        player.playbackRate=speed;
      }
    });
  },[volume,muted,speed]);""",
"volume effect"
)

# Replace playSong
start = s.find("  async function playSong(song){")
end = s.find("  async function restoreLibraryBackup(event){", start)
if start < 0 or end < 0:
    raise SystemExit("PATCH STOPPED: playSong boundaries not found.")

s = s[:start] + """  async function playSong(song){
    if(!song)return;
    const {data,error}=await supabase.storage.from('music').createSignedUrl(song.storage_path,3600);
    if(error){setNotice(error.message);return}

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
    setUrl(data.signedUrl);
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
      player.src=data.signedUrl;
      player.volume=muted?0:volume;
      player.playbackRate=speed;
      player.load();
      player.play().catch(()=>setPlaying(false));
    },150);
  }

""" + s[end:]

# Next track selection and preloading
anchor = "  function handleSongEnded(){"
if anchor not in s:
    raise SystemExit("PATCH STOPPED: handleSongEnded not found.")

transition_functions = """  function getNextTransitionSong(){
    if(!visible.length)return null;

    const index=visible.findIndex(song=>song.id===current?.id);
    if(shuffle && visible.length>1){
      const choices=visible.filter(song=>song.id!==current?.id);
      return choices[Math.floor(Math.random()*choices.length)]||null;
    }

    let nextIndex=index+1;
    if(nextIndex>=visible.length && repeatMode==='all')nextIndex=0;
    return nextIndex>=0 && nextIndex<visible.length?visible[nextIndex]:null;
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
      const {data,error}=await supabase.storage.from('music').createSignedUrl(song.storage_path,3600);
      if(error)throw error;

      if(transitionRef.current)return;

      target.pause();
      target.src=data.signedUrl;
      target.volume=0;
      target.playbackRate=speed;
      target.load();

      preloadedRef.current={
        song,
        url:data.signedUrl,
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

"""
s = s.replace(anchor, transition_functions + anchor, 1)

# Replace end handler
start = s.find("  function handleSongEnded(){")
end = s.find("  useEffect(()=>{", start)
if start < 0 or end < 0:
    raise SystemExit("PATCH STOPPED: end handler boundaries not found.")

s = s[:start] + """  function handleSongEnded(){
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
      startDeckTransition(next,0);
      return;
    }

    const song=getNextTransitionSong();
    if(song){
      playSong(song);
    }else{
      setPlaying(false);
    }
  }

""" + s[end:]

# Route both audio elements through the existing equalizer filters
start = s.find("  function setupEqualizer(){")
end = s.find("  function startSleepTimer(", start)
if start < 0 or end < 0:
    raise SystemExit("PATCH STOPPED: equalizer function boundaries not found.")

s = s[:start] + """  function setupEqualizer(){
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

""" + s[end:]

# Insert transition controls
anchor = '<div className="player-tools">'
controls = """          <div className="transition-controls">
            <button
              className={transitionMode==='crossfade'?'player-active':''}
              onClick={()=>setTransitionMode(v=>v==='crossfade'?'off':'crossfade')}>
              Crossfade {transitionMode==='crossfade'?'ON':'OFF'}
            </button>
            <button
              className={transitionMode==='gapless'?'player-active':''}
              onClick={()=>setTransitionMode(v=>v==='gapless'?'off':'gapless')}>
              Gapless {transitionMode==='gapless'?'ON':'OFF'}
            </button>
            {transitionMode==='crossfade'&&<label>
              Fade {crossfadeSeconds}s
              <input type="range" min="1" max="10" step="1"
                value={crossfadeSeconds}
                onChange={e=>setCrossfadeSeconds(Number(e.target.value))}/>
            </label>}
          </div>

"""
if anchor not in s:
    raise SystemExit("Player tools section not found. No source changes saved.")
s=s.replace(anchor, controls+anchor, 1)

# Replace the single audio element with two hidden decks
start = s.find('    <audio crossOrigin="anonymous"')
end = s.find('/>', start)
if start < 0 or end < 0:
    raise SystemExit("PATCH STOPPED: audio JSX element not found.")

audio_jsx = """    <>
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
    </>"""

s = s[:start] + audio_jsx + s[end+2:]

p.write_text(s, encoding="utf-8")
print("Player source updated.")

# Append CSS safely without decoding the legacy CSS file
css = Path("src/style.css")
css_add = b"""
/* Crossfade and gapless player controls */
.transition-controls{display:flex;align-items:center;justify-content:center;flex-wrap:wrap;gap:9px;margin:10px 0;padding:8px 10px;background:#111b2b;border:1px solid #293b54;border-radius:10px}
.transition-controls button{padding:7px 11px;border:1px solid #52627b;border-radius:8px;background:#26364e;color:#f5f7ff;cursor:pointer}
.transition-controls button.player-active{background:#245b50;border-color:#58b99d;color:#fff}
.transition-controls label{display:flex;align-items:center;gap:8px;color:#e7efff;font-size:12px}
.transition-controls input{width:105px;accent-color:#75e4c2}
"""
with css.open("ab") as f:
    f.write(css_add)

print("CSS added safely.")
print("Backup:", backup)
