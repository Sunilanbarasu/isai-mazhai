from pathlib import Path

p = Path("src/main.jsx")
s = p.read_text(encoding="utf-8")

# Add equalizer state and refs
state_anchor = "  const [speed,setSpeed]=useState(1);"
if "const [eqEnabled,setEqEnabled]" not in s:
    if state_anchor not in s:
        raise SystemExit("Could not find playback speed state. No changes saved.")
    s = s.replace(state_anchor, state_anchor + """
  const [eqEnabled,setEqEnabled]=useState(false);
  const [eqBass,setEqBass]=useState(0);
  const [eqMid,setEqMid]=useState(0);
  const [eqTreble,setEqTreble]=useState(0);
  const audioContextRef=useRef(null);
  const eqNodesRef=useRef(null);""", 1)

# Create the audio processing chain once
if "function setupEqualizer" not in s:
    anchor = "  function startSleepTimer("
    if anchor not in s:
        raise SystemExit("Could not find sleep timer function. No changes saved.")

    setup = """  function setupEqualizer(){
    if(!audio.current || eqNodesRef.current)return;

    try{
      const AudioContextClass=window.AudioContext||window.webkitAudioContext;
      if(!AudioContextClass)throw new Error('Web Audio is not supported.');

      const context=new AudioContextClass();
      const source=context.createMediaElementSource(audio.current);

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

      source.connect(bass);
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

"""
    s = s.replace(anchor, setup + anchor, 1)

# Add effects to initialize and update the equalizer
if "eqNodesRef.current.bass.gain.value" not in s:
    anchor = "  function setupEqualizer(){"
    effects = """  useEffect(()=>{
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

"""
    s = s.replace(anchor, effects + anchor, 1)

# Ensure cross-origin permission is requested before audio loads
audio_tag = '<audio className="player-audio"'
if audio_tag in s and '<audio crossOrigin="anonymous" className="player-audio"' not in s:
    s = s.replace(audio_tag, '<audio crossOrigin="anonymous" onPlayCapture={()=>audioContextRef.current?.resume().catch(()=>{})} className="player-audio"', 1)

# Add equalizer controls before the audio element
if 'className="eq-panel"' not in s:
    audio_tag = '<audio crossOrigin="anonymous"'
    if audio_tag not in s:
        audio_tag = '<audio className="player-audio"'
    if audio_tag not in s:
        raise SystemExit("Could not find audio player element. No changes saved.")

    panel = """<div className="eq-panel">
      <div className="eq-heading">
        <b>Equalizer</b>
        <button type="button" onClick={()=>setEqEnabled(v=>!v)} className={eqEnabled?'eq-toggle active':'eq-toggle'}>
          {eqEnabled?'ON':'OFF'}
        </button>
        <button type="button" onClick={()=>{setEqEnabled(true);setEqBass(8);setEqMid(0);setEqTreble(2)}} className="eq-boost">
          Bass Boost
        </button>
        <button type="button" onClick={()=>{setEqBass(0);setEqMid(0);setEqTreble(0);setEqEnabled(false)}} className="eq-reset">
          Reset
        </button>
      </div>
      <label>Bass <span>{eqBass} dB</span>
        <input type="range" min="-12" max="12" step="1" value={eqBass} onChange={e=>setEqBass(Number(e.target.value))}/>
      </label>
      <label>Mid <span>{eqMid} dB</span>
        <input type="range" min="-12" max="12" step="1" value={eqMid} onChange={e=>setEqMid(Number(e.target.value))}/>
      </label>
      <label>Treble <span>{eqTreble} dB</span>
        <input type="range" min="-12" max="12" step="1" value={eqTreble} onChange={e=>setEqTreble(Number(e.target.value))}/>
      </label>
    </div>
    """
    s = s.replace(audio_tag, panel + audio_tag, 1)

p.write_text(s, encoding="utf-8")
print("Equalizer and Bass Boost added.")

css = Path("src/style.css")
styles = """
/* Isai Mazhai Equalizer */
.eq-panel{margin:12px 0;padding:14px;background:#172235;border:1px solid #34445d;border-radius:12px;color:#edf3ff}
.eq-heading{display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:12px}
.eq-heading b{margin-right:auto;color:#fff}
.eq-panel button{border:1px solid #52627b;border-radius:7px;padding:6px 10px;background:#26364e;color:#f5f7ff;cursor:pointer}
.eq-panel .eq-toggle.active{background:#176b50;border-color:#2caa7c}
.eq-panel .eq-boost{background:#68451c;border-color:#b47b32}
.eq-panel label{display:grid;grid-template-columns:65px 55px 1fr;align-items:center;gap:10px;margin:9px 0;color:#e8edf7}
.eq-panel label span{text-align:right;font-size:12px;color:#b9c7dc}
.eq-panel input[type=range]{width:100%;accent-color:#56b9a2}
@media(max-width:520px){.eq-panel{padding:10px}.eq-panel label{grid-template-columns:48px 45px 1fr;gap:6px}}
"""
with css.open("a", encoding="utf-8") as f:
    f.write("\n" + styles)
print("Equalizer styling added.")
