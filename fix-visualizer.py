from pathlib import Path

p=Path("src/main.jsx")
s=p.read_text(encoding="utf-8")

# Add refs
anchor="  const eqNodesRef=useRef(null);"
if "const analyserRef=useRef(null);" not in s:
    if anchor not in s:
        raise SystemExit("Equalizer refs not found. No changes saved.")
    s=s.replace(anchor,anchor+"""
  const analyserRef=useRef(null);
  const visualizerCanvasRef=useRef(null);""",1)

# Connect analyser into the existing equalizer audio chain
old="      treble.connect(context.destination);"
new="""      const analyser=context.createAnalyser();
      analyser.fftSize=128;
      analyser.smoothingTimeConstant=0.82;
      treble.connect(analyser);
      analyser.connect(context.destination);
      analyserRef.current=analyser;"""

if old in s:
    s=s.replace(old,new,1)
elif "treble.connect(analyser);" not in s:
    raise SystemExit("Could not find equalizer audio output connection. No changes saved.")

# Add animation effect
if "const drawAudioVisualizer=()" not in s:
    anchor="  function setupEqualizer(){"
    if anchor not in s:
        raise SystemExit("Equalizer setup function not found. No changes saved.")

    effect="""  const drawAudioVisualizer=()=>{
    const canvas=visualizerCanvasRef.current;
    const analyser=analyserRef.current;
    if(!canvas || !analyser)return;

    const ctx=canvas.getContext('2d');
    const bufferLength=analyser.frequencyBinCount;
    const data=new Uint8Array(bufferLength);
    let frameId;

    const draw=()=>{
      frameId=requestAnimationFrame(draw);
      const width=canvas.clientWidth;
      const height=canvas.clientHeight;
      const ratio=window.devicePixelRatio||1;

      if(canvas.width!==Math.floor(width*ratio) || canvas.height!==Math.floor(height*ratio)){
        canvas.width=Math.floor(width*ratio);
        canvas.height=Math.floor(height*ratio);
      }

      ctx.setTransform(ratio,0,0,ratio,0,0);
      ctx.clearRect(0,0,width,height);
      analyser.getByteFrequencyData(data);

      const bars=36;
      const gap=3;
      const barWidth=Math.max(2,(width-gap*(bars-1))/bars);

      for(let i=0;i<bars;i++){
        const index=Math.floor(i*bufferLength/bars);
        const value=data[index]/255;
        const barHeight=Math.max(3,value*height*0.92);
        const x=i*(barWidth+gap);
        const y=height-barHeight;

        const gradient=ctx.createLinearGradient(0,y,0,height);
        gradient.addColorStop(0,'#75e4c2');
        gradient.addColorStop(1,'#3988d6');
        ctx.fillStyle=gradient;
        ctx.beginPath();
        ctx.roundRect(x,y,barWidth,barHeight,3);
        ctx.fill();
      }
    };

    draw();
    return ()=>cancelAnimationFrame(frameId);
  };

  useEffect(()=>{
    if(!url || !analyserRef.current)return;
    const cleanup=drawAudioVisualizer();
    return ()=>{if(cleanup)cleanup()};
  },[url]);

"""
    s=s.replace(anchor,effect+anchor,1)

# Add visualizer display before audio element
if 'className="im-audio-visualizer"' not in s:
    audio_tag='<audio crossOrigin="anonymous"'
    if audio_tag not in s:
        audio_tag='<audio className="player-audio"'
    if audio_tag not in s:
        raise SystemExit("Audio element not found. No changes saved.")

    visualizer="""<div className="im-visualizer-wrap">
      <span className="im-visualizer-label">NOW PLAYING</span>
      <canvas className="im-audio-visualizer" ref={visualizerCanvasRef}/>
    </div>
    """
    s=s.replace(audio_tag,visualizer+audio_tag,1)

p.write_text(s,encoding="utf-8")
print("Audio visualizer added.")

css=Path("src/style.css")
css.write_text(css.read_text(encoding="utf-8")+"""
/* Isai Mazhai audio visualizer */
.im-visualizer-wrap{width:100%;margin:12px 0 8px;padding:10px 12px;background:#111b2b;border:1px solid #293b54;border-radius:12px;overflow:hidden}
.im-visualizer-label{display:block;font-size:10px;letter-spacing:1.5px;font-weight:700;color:#9db4ce;margin-bottom:6px}
.im-audio-visualizer{display:block;width:100%;height:66px}
""",encoding="utf-8")
print("Visualizer styling added.")
