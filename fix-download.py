from pathlib import Path

p = Path("src/main.jsx")
s = p.read_text(encoding="utf-8")

if "async function downloadCurrentSong()" not in s:
    anchor = "  function startSmartMix(){"
    assert anchor in s, "Smart Mix function not found"

    fn = """  async function downloadCurrentSong(){
    if(!current || !url){
      setNotice('Play a song first.');
      return;
    }

    try{
      setBackupBusy(true);
      const response=await fetch(url);
      if(!response.ok)throw new Error('Download failed.');

      const blob=await response.blob();
      const objectUrl=URL.createObjectURL(blob);
      const link=document.createElement('a');

      link.href=objectUrl;
      link.download=current.filename||current.title||'isai-mazhai-song';
      document.body.appendChild(link);
      link.click();
      link.remove();

      setTimeout(()=>URL.revokeObjectURL(objectUrl),1000);
      setNotice('Song download started.');
    }catch(error){
      setNotice('Download failed: '+error.message);
    }finally{
      setBackupBusy(false);
    }
  }

"""
    s=s.replace(anchor,fn+anchor,1)
    p.write_text(s,encoding="utf-8")
    print("Download function added.")
else:
    print("Download function already exists.")
