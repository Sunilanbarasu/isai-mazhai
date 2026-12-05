from pathlib import Path
p=Path("src/main.jsx")
s=p.read_text(encoding="utf-8")

old="""            <button onClick={()=>backupInput.current?.click()} disabled={backupBusy}>
              Restore backup
            </button>
            <input ref={backupInput} hidden type="file" accept=".json,application/json"
              onChange={e=>{if(e.target.files?.[0])restoreLibraryBackup(e.target.files[0]);e.target.value=''}}/>
"""

if old not in s:
    print("Duplicate block not found exactly. No changes made.")
else:
    s=s.replace(old,"",1)
    p.write_text(s,encoding="utf-8")
    print("Duplicate Restore Backup button removed.")
