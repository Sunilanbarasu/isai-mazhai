from pathlib import Path

p=Path("src/main.jsx")
s=p.read_text(encoding="utf-8")

if "const [eqOpen,setEqOpen]" not in s:
    anchor="  const [eqEnabled,setEqEnabled]=useState(false);"
    if anchor not in s:
        raise SystemExit("Equalizer state not found.")
    s=s.replace(anchor,anchor+"\n  const [eqOpen,setEqOpen]=useState(false);",1)

start=s.find('<div className="eq-panel">')
if start<0:
    raise SystemExit("Equalizer panel not found.")

end=s.find('</div>\n    <audio',start)
if end<0:
    raise SystemExit("Could not locate end of Equalizer panel.")

old=s[start:end+6]

new="""<button type="button" className="eq-open-button" onClick={()=>setEqOpen(true)}>Equalizer</button>
    {eqOpen&&<div className="eq-modal-backdrop" onClick={()=>setEqOpen(false)}>
      <div className="eq-modal" onClick={e=>e.stopPropagation()}>
        <div className="eq-modal-title">
          <h3>Equalizer Settings</h3>
          <button type="button" onClick={()=>setEqOpen(false)}>Close</button>
        </div>
        <div className="eq-panel">
          <div className="eq-heading">
            <b>Equalizer</b>
            <button type="button" onClick={()=>setEqEnabled(v=>!v)} className={eqEnabled?'eq-toggle active':'eq-toggle'}>{eqEnabled?'ON':'OFF'}</button>
            <button type="button" onClick={()=>{setEqEnabled(true);setEqBass(8);setEqMid(0);setEqTreble(2)}} className="eq-boost">Bass Boost</button>
            <button type="button" onClick={()=>{setEqBass(0);setEqMid(0);setEqTreble(0);setEqEnabled(false)}} className="eq-reset">Reset</button>
          </div>
          <label>Bass <span>{eqBass} dB</span><input type="range" min="-12" max="12" step="1" value={eqBass} onChange={e=>setEqBass(Number(e.target.value))}/></label>
          <label>Mid <span>{eqMid} dB</span><input type="range" min="-12" max="12" step="1" value={eqMid} onChange={e=>setEqMid(Number(e.target.value))}/></label>
          <label>Treble <span>{eqTreble} dB</span><input type="range" min="-12" max="12" step="1" value={eqTreble} onChange={e=>setEqTreble(Number(e.target.value))}/></label>
        </div>
      </div>
    </div>}"""

s=s[:start]+new+s[end+6:]
p.write_text(s,encoding="utf-8")
print("Equalizer changed to one-word button with popup settings.")

css=Path("src/style.css")
css.write_text(css.read_text(encoding="utf-8")+"""
.eq-open-button{padding:7px 13px;border:1px solid #52627b;border-radius:8px;background:#26364e;color:#f5f7ff;cursor:pointer}
.eq-modal-backdrop{position:fixed;inset:0;z-index:9999;background:#000a;display:flex;align-items:center;justify-content:center;padding:16px}
.eq-modal{width:min(440px,100%);background:#171e2b;color:#edf3ff;border:1px solid #394960;border-radius:16px;padding:18px;box-shadow:0 18px 60px #0009}
.eq-modal-title{display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:14px}
.eq-modal-title h3{margin:0;color:#fff}
.eq-modal-title button{background:#273449;color:#fff;border:1px solid #52627b;border-radius:7px;padding:7px 11px;cursor:pointer}
.eq-modal .eq-panel{margin:0}
""",encoding="utf-8")
