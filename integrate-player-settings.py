from pathlib import Path
p=Path("src/main.jsx")
s=p.read_text(encoding="utf-8-sig")

# Add settings popup state
anchor="const [eqOpen,setEqOpen]=useState(false);"
if "const [settingsOpen,setSettingsOpen]" not in s:
    if anchor not in s: raise SystemExit("Settings state anchor missing")
    s=s.replace(anchor,anchor+"\n  const [settingsOpen,setSettingsOpen]=useState(false);",1)

# Remove standalone transition controls
start=s.find('<div className="transition-controls">')
if start<0: raise SystemExit("Transition controls not found")
end=s.find('</div>',start)+len('</div>')
s=s[:start]+s[end:]

# Remove separate Equalizer button and popup wrapper, keep EQ panel content
eq_start=s.find('<button type="button" className="eq-open-button"')
if eq_start<0: raise SystemExit("Equalizer button not found")
eq_end=s.find('{eqOpen&&<div className="eq-modal-backdrop"',eq_start)
if eq_end<0: raise SystemExit("Equalizer popup not found")
inner_start=s.find('<div className="eq-panel">',eq_end)
inner_end=s.find('</div>\n      </div>\n    </div>}',inner_start)
if inner_start<0 or inner_end<0: raise SystemExit("Equalizer panel boundary not found")
panel_end=s.find('</div>',inner_end)+len('</div>')
eq_panel=s[inner_start:panel_end]
s=s[:eq_start]+s[panel_end:]

# Remove speed and sleep controls from player tools
for label in ['Speed','Sleep']:
    marker=f'<label className="player-select">\n            {label}'
    a=s.find(marker)
    if a<0: raise SystemExit(f"{label} control not found")
    b=s.find('</label>',a)+len('</label>')
    s=s[:a]+s[b:]

# Insert one settings button and popup before audio decks
audio_anchor='    <>\n      <audio crossOrigin="anonymous" preload="auto"'
if audio_anchor not in s: raise SystemExit("Audio deck anchor not found")
popup='''    <button type="button" className="eq-open-button settings-open-button" onClick={()=>setSettingsOpen(true)}>⚙ Settings</button>
    {settingsOpen&&<div className="eq-modal-backdrop" onClick={()=>setSettingsOpen(false)}>
      <div className="eq-modal settings-modal" onClick={e=>e.stopPropagation()}>
        <div className="eq-modal-title">
          <h3>Player Settings</h3>
          <button type="button" onClick={()=>setSettingsOpen(false)}>Close</button>
        </div>
        <div className="settings-section">
          <label className="player-select">Playback Speed
            <select value={speed} onChange={e=>setSpeed(Number(e.target.value))}>
              <option value="0.5">0.5x</option><option value="0.75">0.75x</option>
              <option value="1">1x</option><option value="1.25">1.25x</option>
              <option value="1.5">1.5x</option><option value="1.75">1.75x</option><option value="2">2x</option>
            </select>
          </label>
          <label className="player-select">Sleep Timer
            <select value={sleepMinutes} onChange={e=>startSleepTimer(Number(e.target.value))}>
              <option value="0">Off</option><option value="15">15 min</option>
              <option value="30">30 min</option><option value="60">60 min</option>
            </select>
          </label>
          <div className="transition-controls">
            <button className={transitionMode==='crossfade'?'player-active':''} onClick={()=>setTransitionMode(v=>v==='crossfade'?'off':'crossfade')}>Crossfade {transitionMode==='crossfade'?'ON':'OFF'}</button>
            <button className={transitionMode==='gapless'?'player-active':''} onClick={()=>setTransitionMode(v=>v==='gapless'?'off':'gapless')}>Gapless {transitionMode==='gapless'?'ON':'OFF'}</button>
            {transitionMode==='crossfade'&&<label>Fade {crossfadeSeconds}s
              <input type="range" min="1" max="10" value={crossfadeSeconds} onChange={e=>setCrossfadeSeconds(Number(e.target.value))}/>
            </label>}
          </div>
          '''+eq_panel+'''
        </div>
      </div>
    </div>}
'''
s=s.replace(audio_anchor,popup+audio_anchor,1)
p.write_text(s,encoding="utf-8")
print("Settings popup integrated.")
