from pathlib import Path

p=Path("src/main.jsx")
s=p.read_text(encoding="utf-8")

# Remove visualizer canvas JSX
start=s.find('<div className="im-visualizer-wrap">')
if start>=0:
    end=s.find('</div>',start)+6
    s=s[:start]+s[end:]

# Remove visualizer animation effect
start=s.find('  const drawAudioVisualizer=()=>')
if start>=0:
    end=s.find('  function setupEqualizer(){',start)
    if end<0:
        raise SystemExit("Could not find Equalizer setup boundary.")
    s=s[:start]+s[end:]

# Remove analyser setup; connect treble directly to output
s=s.replace("""      const analyser=context.createAnalyser();
      analyser.fftSize=128;
      analyser.smoothingTimeConstant=0.82;
      treble.connect(analyser);
      analyser.connect(context.destination);
      analyserRef.current=analyser;""","""      treble.connect(context.destination);""")

s=s.replace("  const analyserRef=useRef(null);\n","")
s=s.replace("  const visualizerCanvasRef=useRef(null);\n","")

p.write_text(s,encoding="utf-8")

css=Path("src/style.css")
styles=css.read_text(encoding="utf-8")
import re
styles=re.sub(r'/\* Isai Mazhai audio visualizer \*/.*?(?=\n/\*|\Z)', '', styles, flags=re.S)
css.write_text(styles,encoding="utf-8")

print("Audio Visualizer removed. Equalizer retained.")
