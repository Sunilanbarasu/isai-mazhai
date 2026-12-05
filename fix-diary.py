from pathlib import Path

p = Path("src/main.jsx")
s = p.read_text(encoding="utf-8")

old = "  const [diaryEntries,setDiaryEntries]=useState([]);"
new = """  const [diaryEntries,setDiaryEntries]=useState(()=>{
    try{return JSON.parse(localStorage.getItem('im-diary')||'[]')}
    catch{return []}
  });"""

if old in s:
    s = s.replace(old, new, 1)
elif "const [diaryEntries,setDiaryEntries]=useState(()=>" not in s:
    raise SystemExit("Could not find diary state line. No changes saved.")

if "function saveDiary()" not in s:
    anchor = "  function startSmartMix(){"
    if anchor not in s:
        raise SystemExit("Could not find Smart Mix function. No changes saved.")

    fn = """  function saveDiary(){
    const entryText=diaryText.trim();
    if(!entryText){
      setNotice('Write a memory before saving.');
      return;
    }

    const item={
      id:Date.now().toString(),
      mood:diaryMood,
      entry:entryText,
      song_id:current?.id||null,
      song_title:current?.title||'',
      artist:current?.artist||'',
      created_at:new Date().toISOString()
    };

    setDiaryEntries(old=>{
      const updated=[item,...old];
      try{localStorage.setItem('im-diary',JSON.stringify(updated))}
      catch(error){setNotice('Could not save diary: '+error.message)}
      return updated;
    });

    setDiaryText('');
    setNotice('Music memory saved.');
  }

"""
    s = s.replace(anchor, fn + anchor, 1)

p.write_text(s, encoding="utf-8")
print("Music diary save and local storage added.")
