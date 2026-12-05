from pathlib import Path

p = Path("src/main.jsx")
s = p.read_text(encoding="utf-8")

if "function startSmartMix()" not in s:
    anchor = "  function formatTime(value){"
    assert anchor in s, "Player function location not found"

    fn = """  function startSmartMix(){
    if(!visible.length){
      setNotice('Add songs to your library to start Smart Mix.');
      return;
    }
    const choices=visible.filter(song=>song.id!==current?.id);
    const pool=choices.length?choices:visible;
    const selected=pool[Math.floor(Math.random()*pool.length)];
    setShuffle(true);
    playSong(selected);
    setNotice('Smart Mix started.');
  }

"""
    s = s.replace(anchor, fn + anchor, 1)
    p.write_text(s, encoding="utf-8")
    print("Smart Mix function added.")
else:
    print("Smart Mix function already exists.")
