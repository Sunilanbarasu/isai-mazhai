from pathlib import Path

p = Path("src/main.jsx")
s = p.read_text(encoding="utf-8")

if "async function restoreLibraryBackup(event)" not in s:
    anchor = "  function startSmartMix(){"
    assert anchor in s, "Smart Mix function anchor not found"

    fn = """  async function restoreLibraryBackup(event){
    const file=event.target.files?.[0];
    if(!file)return;

    try{
      setBackupBusy(true);
      const backup=JSON.parse(await file.text());

      if(backup.app!=='Isai Mazhai' ||
         !Array.isArray(backup.songs) ||
         !Array.isArray(backup.folders) ||
         !Array.isArray(backup.playlists)){
        throw new Error('Invalid Isai Mazhai backup file.');
      }

      const restoreRows=rows=>rows.map(row=>({
        ...row,
        user_id:session.user.id
      }));

      if(backup.folders.length){
        const result=await supabase.from('folders')
          .upsert(restoreRows(backup.folders),{onConflict:'id'});
        if(result.error)throw result.error;
      }

      if(backup.songs.length){
        const result=await supabase.from('songs')
          .upsert(restoreRows(backup.songs),{onConflict:'id'});
        if(result.error)throw result.error;
      }

      if(backup.playlists.length){
        const result=await supabase.from('playlists')
          .upsert(restoreRows(backup.playlists),{onConflict:'id'});
        if(result.error)throw result.error;
      }

      await loadLibrary();
      setNotice('Backup restored. Existing records were merged.');
    }catch(error){
      setNotice('Restore failed: '+error.message);
    }finally{
      setBackupBusy(false);
      event.target.value='';
    }
  }

"""
    s=s.replace(anchor,fn+anchor,1)

if 'id="im-backup-file"' not in s:
    anchor = '<button onClick={exportLibraryBackup}'
    assert anchor in s, "Export backup button not found"

    restore_ui = '''<input id="im-backup-file" type="file" accept=".json,application/json" style={{display:'none'}} onChange={restoreLibraryBackup}/>
            <button onClick={()=>document.getElementById('im-backup-file')?.click()} disabled={backupBusy}>Restore backup</button>
            '''
    s=s.replace(anchor,restore_ui+anchor,1)

p.write_text(s,encoding="utf-8")
print("Backup restore feature added.")
