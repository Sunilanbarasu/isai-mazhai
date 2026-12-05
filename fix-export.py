from pathlib import Path

p = Path("src/main.jsx")
s = p.read_text(encoding="utf-8")

if "async function exportLibraryBackup()" not in s:
    anchor = "  function formatTime(value){"
    assert anchor in s, "Could not find insertion point"

    fn = """  async function exportLibraryBackup(){
    try{
      setBackupBusy(true);
      const backup={
        app:'Isai Mazhai',
        version:1,
        exportedAt:new Date().toISOString(),
        songs,
        folders,
        playlists
      };
      const blob=new Blob(
        [JSON.stringify(backup,null,2)],
        {type:'application/json'}
      );
      const link=document.createElement('a');
      const objectUrl=URL.createObjectURL(blob);
      link.href=objectUrl;
      link.download='isai-mazhai-backup-'+new Date().toISOString().slice(0,10)+'.json';
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(objectUrl);
      setNotice('Library metadata backup downloaded.');
    }catch(error){
      setNotice('Backup failed: '+error.message);
    }finally{
      setBackupBusy(false);
    }
  }

"""
    s = s.replace(anchor, fn + anchor, 1)
    p.write_text(s, encoding="utf-8")
    print("Export backup function added.")
else:
    print("Export backup function already exists.")
