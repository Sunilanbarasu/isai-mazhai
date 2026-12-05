from pathlib import Path
import re
import sys

p = Path("src/main.jsx")
css = Path("src/style.css")
s = p.read_text(encoding="utf-8-sig")
c = css.read_text(encoding="utf-8-sig")

state_anchor = "  const [menuSong,setMenuSong]=useState(null);"
if s.count(state_anchor) != 1:
    print("Could not safely locate player state. No changes made.")
    sys.exit(1)

states = """
  const [shuffle,setShuffle]=useState(false);
  const [repeatMode,setRepeatMode]=useState('off');
  const [currentTime,setCurrentTime]=useState(0);
  const [duration,setDuration]=useState(0);
  const [volume,setVolume]=useState(0.8);
  const [muted,setMuted]=useState(false);
  const [speed,setSpeed]=useState(1);
  const [abA,setAbA]=useState(null);
  const [abB,setAbB]=useState(null);
  const [sleepMinutes,setSleepMinutes]=useState(0);
  const sleepRef=useRef(null);
"""
s = s.replace(state_anchor, state_anchor + states, 1)

ref_anchor = "  const zipInput=useRef(null);"
if s.count(ref_anchor) != 1:
    print("Could not safely locate player refs. No changes made.")
    sys.exit(1)

effects = """
  const sleepTimerRef=useRef(null);

  useEffect(()=>{
    if(audio.current){
      audio.current.volume=muted?0:volume;
      audio.current.playbackRate=speed;
    }
  },[volume,muted,speed]);

  useEffect(()=>()=> {
    if(sleepTimerRef.current) clearTimeout(sleepTimerRef.current);
  },[]);
"""
s = s.replace(ref_anchor, ref_anchor + effects, 1)

function_anchor = "  async function toggleFav(song){"
if s.count(function_anchor) != 1:
    print("Could not safely locate playback functions. No changes made.")
    sys.exit(1)

functions = """
  function formatTime(value){
    if(!Number.isFinite(value)) return '0:00';
    const mins=Math.floor(value/60);
    const secs=Math.floor(value%60);
    return `${mins}:${String(secs).padStart(2,'0')}`;
  }

  function playStep(direction){
    if(!visible.length) return;
    const index=visible.findIndex(s=>s.id===current?.id);
    let nextIndex=index+direction;

    if(shuffle && visible.length>1){
      const choices=visible.filter(s=>s.id!==current?.id);
      const chosen=choices[Math.floor(Math.random()*choices.length)];
      if(chosen) playSong(chosen);
      return;
    }

    if(repeatMode==='all'){
      if(nextIndex<0) nextIndex=visible.length-1;
      if(nextIndex>=visible.length) nextIndex=0;
    }

    if(nextIndex>=0 && nextIndex<visible.length){
      playSong(visible[nextIndex]);
    }
  }

  function handleSongEnded(){
    if(repeatMode==='one'){
      if(audio.current){
        audio.current.currentTime=0;
        audio.current.play().catch(()=>setPlaying(false));
      }
      return;
    }

    if(shuffle && visible.length>1){
      playStep(1);
      return;
    }

    const index=visible.findIndex(s=>s.id===current?.id);
    if(index>=0 && index<visible.length-1){
      playSong(visible[index+1]);
    }else if(repeatMode==='all' && visible.length){
      playSong(visible[0]);
    }else{
      setPlaying(false);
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

"""
s = s.replace(function_anchor, functions + function_anchor, 1)

player_pattern = re.compile(
    r'      \{current&&<footer className="player">.*?</footer>\}',
    re.S
)

player = """      {current&&<footer className="player player-advanced">
        <div className="player-main">
          <div className="songinfo player-song">
            <b>{current.title}</b>
            <small>{current.artist||current.filename}</small>
          </div>

          <div className="controls">
            <button className={shuffle?'player-active':''} title="Shuffle" onClick={()=>setShuffle(v=>!v)}>⇄</button>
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

          <label className="player-select">
            Speed
            <select value={speed} onChange={e=>setSpeed(Number(e.target.value))}>
              <option value="0.5">0.5×</option>
              <option value="0.75">0.75×</option>
              <option value="1">1×</option>
              <option value="1.25">1.25×</option>
              <option value="1.5">1.5×</option>
              <option value="1.75">1.75×</option>
              <option value="2">2×</option>
            </select>
          </label>

          <label className="player-select">
            Sleep
            <select value={sleepMinutes} onChange={e=>startSleepTimer(Number(e.target.value))}>
              <option value="0">Off</option>
              <option value="15">15 min</option>
              <option value="30">30 min</option>
              <option value="60">60 min</option>
            </select>
          </label>

          <button title={muted?'Unmute':'Mute'} onClick={()=>setMuted(v=>!v)}>
            {muted?'Unmute':'Mute'}
          </button>
          <input className="volume-slider" aria-label="Volume" type="range"
            min="0" max="1" step="0.01" value={muted?0:volume}
            onChange={e=>{setVolume(Number(e.target.value));setMuted(false)}}/>
        </div>

        <audio className="player-audio" ref={audio} src={url}
          onEnded={handleSongEnded}
          onPlay={()=>setPlaying(true)}
          onPause={()=>setPlaying(false)}
          onLoadedMetadata={e=>setDuration(e.currentTarget.duration||0)}
          onDurationChange={e=>setDuration(e.currentTarget.duration||0)}
          onTimeUpdate={e=>{
            const t=e.currentTarget.currentTime;
            setCurrentTime(t);
            if(abA!==null && abB!==null && abB>abA && t>=abB){
              e.currentTarget.currentTime=abA;
            }
          }}/>
      </footer>}"""

s, count = player_pattern.subn(player, s, count=1)
if count != 1:
    print("Could not safely replace the existing player. No changes made.")
    sys.exit(1)

if ".player-advanced" not in c:
    c += """

/* Isai Mazhai advanced player */
.player-advanced{
  display:flex;
  flex-direction:column;
  align-items:stretch;
  gap:10px;
  padding:12px 4vw;
}
.player-main{
  display:grid;
  grid-template-columns:minmax(120px,1fr) auto minmax(180px,1.5fr);
  align-items:center;
  gap:22px;
}
.player-song{min-width:0}
.player-song b,.player-song small{
  display:block;
  overflow:hidden;
  text-overflow:ellipsis;
  white-space:nowrap;
}
.player-timeline{
  display:flex;
  align-items:center;
  gap:10px;
  color:#bbaed0;
  font-size:11px;
  min-width:0;
}
.player-timeline input,.volume-slider{
  accent-color:#c084fc;
  min-width:0;
  cursor:pointer;
}
.player-timeline input{width:100%}
.player-tools{
  display:flex;
  justify-content:center;
  align-items:center;
  flex-wrap:wrap;
  gap:10px;
  color:#cfc2df;
  font-size:11px;
}
.player-tools button,.player-select select{
  background:#30243e;
  border:1px solid #514064;
  color:#eee4fa;
  border-radius:8px;
  padding:6px 9px;
}
.player-tools button:hover,.player-select select:hover{
  background:#49345f;
}
.player-active{color:#d5a7ff!important;border-color:#a855f7!important}
.player-select{display:flex;align-items:center;gap:5px}
.player-status{color:#a99bb9}
.volume-slider{width:85px}
.player-audio{display:none}
@media(max-width:720px){
  .player-advanced{padding:9px 12px;gap:8px}
  .player-main{grid-template-columns:1fr auto;gap:8px}
  .player-main .player-song{grid-column:1/-1}
  .player-timeline{grid-column:1/-1;grid-row:2}
  .player-tools{gap:6px}
  .player-tools button,.player-select select{padding:5px 7px;font-size:10px}
  .volume-slider{width:60px}
}
"""
    css.write_text(c, encoding="utf-8")

p.write_text(s, encoding="utf-8")
print("Advanced player upgrade applied.")
