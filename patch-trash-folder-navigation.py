from pathlib import Path
from datetime import datetime
import shutil
import sys

main = Path("src/main.jsx")
css = Path("src/style.css")

if not main.exists() or not css.exists():
    sys.exit("PATCH STOPPED: Project files not found.")

s = main.read_text(encoding="utf-8-sig")
c = css.read_text(encoding="utf-8-sig")

backup = Path("backups") / ("before-trash-folder-navigation-" + datetime.now().strftime("%Y%m%d-%H%M%S"))
backup.mkdir(parents=True, exist_ok=True)
shutil.copy2(main, backup / "main.jsx")
shutil.copy2(css, backup / "style.css")
print("Backup:", backup)

def replace_once(source, old, new, label):
    count = source.count(old)
    if count != 1:
        raise RuntimeError(f"{label}: expected 1 match, found {count}")
    return source.replace(old, new, 1)

try:
    # Folder navigation: close mobile drawer after selecting a destination.
    anchor = "  function toggleSongSelection(id){"
    navigation = """  function navigateLibraryFolder(nextFolder){
    setFolder(nextFolder);
    setSelectedSongIds([]);
    setSelectionMode(false);
    if(window.matchMedia('(max-width: 860px)').matches){
      document.body.classList.remove('nav-open');
    }
  }

"""
    s = replace_once(s, anchor, navigation + anchor, "Navigation helper")

    nav_replacements = [
        ("onClick={()=>setFolder('all')}", "onClick={()=>navigateLibraryFolder('all')}"),
        ("onClick={()=>setFolder('favorites')}", "onClick={()=>navigateLibraryFolder('favorites')}"),
        ("onClick={()=>setFolder('recent')}", "onClick={()=>navigateLibraryFolder('recent')}"),
        ("onClick={()=>setFolder('most')}", "onClick={()=>navigateLibraryFolder('most')}"),
        ("onClick={()=>setFolder(`folder:${f.id}`)}", "onClick={()=>navigateLibraryFolder(`folder:${f.id}`)}"),
        ("onClick={()=>setFolder(`playlist:${p.id}`)}", "onClick={()=>navigateLibraryFolder(`playlist:${p.id}`)}"),
        ("onClick={()=>setFolder('trash')}", "onClick={()=>navigateLibraryFolder('trash')}"),
    ]
    for old, new in nav_replacements:
        s = replace_once(s, old, new, "Sidebar navigation " + old)

    # Select all songs currently visible, including deleted songs in Recently Deleted.
    old = """  function toggleSelectVisible(){
    const ids=visible.filter(song=>!song.deleted_at).map(song=>song.id);
    const allSelected=ids.length>0&&ids.every(id=>selectedSongIds.includes(id));
    setSelectedSongIds(current=>allSelected?current.filter(id=>!ids.includes(id)):[...new Set([...current,...ids])]);
  }"""
    new = """  function toggleSelectVisible(){
    const ids=visible.map(song=>song.id);
    const allSelected=ids.length>0&&ids.every(id=>selectedSongIds.includes(id));
    setSelectedSongIds(current=>allSelected?current.filter(id=>!ids.includes(id)):[...new Set([...current,...ids])]);
  }"""
    s = replace_once(s, old, new, "Select all function")

    # Bulk restore.
    anchor = "  async function bulkMoveSelected(folderId){"
    bulk_restore = """  async function bulkRestoreSelected(){
    const ids=selectedSongIds.filter(id=>visible.some(song=>song.id===id&&song.deleted_at));
    if(!ids.length)return;
    if(!window.confirm(`Restore ${ids.length} selected song(s) to your library?`))return;
    const {error}=await supabase.from('songs').update({deleted_at:null}).in('id',ids);
    if(error){setNotice(error.message);return}
    setSongs(current=>current.map(song=>ids.includes(song.id)?{...song,deleted_at:null}:song));
    setSelectedSongIds([]);
    setNotice(`${ids.length} song(s) restored to your library.`);
  }

  async function bulkPermanentlyDeleteSelected(){
    const ids=selectedSongIds.filter(id=>visible.some(song=>song.id===id&&song.deleted_at));
    if(!ids.length)return;
    if(!window.confirm(`Permanently delete ${ids.length} selected song record(s)? The stored audio files will be kept.`))return;
    const {error}=await supabase.from('songs').delete().in('id',ids);
    if(error){setNotice(error.message);return}
    setSongs(current=>current.filter(song=>!ids.includes(song.id)));
    setSelectedSongIds([]);
    setNotice(`${ids.length} song record(s) permanently deleted. Stored audio files were kept.`);
  }

"""
    s = replace_once(s, anchor, bulk_restore + anchor, "Bulk restore functions")

    # Show bulk toolbar in Recently Deleted too.
    old = "{folder!=='trash'&&visible.length>0&&selectionMode&&("
    s = replace_once(s, old, "{visible.length>0&&selectionMode&&(", "Trash toolbar visibility")

    # Select-all checkbox must include all visible songs.
    old = "checked={visible.filter(song=>!song.deleted_at).length>0&&visible.filter(song=>!song.deleted_at).every(song=>selectedSongIds.includes(song.id))}"
    new = "checked={visible.length>0&&visible.every(song=>selectedSongIds.includes(song.id))}"
    s = replace_once(s, old, new, "Select all checkbox")

    # Different bulk actions for Recently Deleted vs normal library.
    old = """              {selectedSongIds.length>0&&(
                <>
                  <span className="im-selected-count">{selectedSongIds.length} selected</span>
                  <button type="button" onClick={()=>bulkMoveSelected(null)}>Move to Unfiled</button>
                  {folders.map(f=><button type="button" key={f.id} onClick={()=>bulkMoveSelected(f.id)}>Folder: {f.name}</button>)}
                  {playlists.map(p=><button type="button" key={p.id} onClick={()=>bulkAddSelectedToPlaylist(p)}>Add to: {p.name}</button>)}
                  <button type="button" className="im-bulk-delete" onClick={bulkDeleteSelected}>Delete selected</button>
                  <button type="button" onClick={()=>{setSelectedSongIds([]);setSelectionMode(false)}}>Clear</button>
                </>
              )}"""
    new = """              {selectedSongIds.length>0&&(
                <>
                  <span className="im-selected-count">{selectedSongIds.filter(id=>visible.some(song=>song.id===id)).length} selected</span>
                  {folder==='trash'?(
                    <>
                      <button type="button" onClick={bulkRestoreSelected}>Restore selected</button>
                      <button type="button" className="im-bulk-delete" onClick={bulkPermanentlyDeleteSelected}>Permanently delete</button>
                    </>
                  ):(
                    <>
                      <button type="button" onClick={()=>bulkMoveSelected(null)}>Move to Unfiled</button>
                      {folders.map(f=><button type="button" key={f.id} onClick={()=>bulkMoveSelected(f.id)}>Folder: {f.name}</button>)}
                      {playlists.map(p=><button type="button" key={p.id} onClick={()=>bulkAddSelectedToPlaylist(p)}>Add to: {p.name}</button>)}
                      <button type="button" className="im-bulk-delete" onClick={bulkDeleteSelected}>Delete selected</button>
                    </>
                  )}
                  <button type="button" onClick={()=>{setSelectedSongIds([]);setSelectionMode(false)}}>Clear</button>
                </>
              )}"""
    s = replace_once(s, old, new, "Bulk toolbar actions")

    # Enable selection mode in Recently Deleted (long-press is disabled for deleted songs).
    anchor = """          <div className="im-feature-strip">"""
    select_button = """          {folder==='trash'&&(
            <div className="im-trash-select-row">
              <button type="button" onClick={()=>{
                setSelectedSongIds([]);
                setSelectionMode(value=>!value);
              }}>
                {selectionMode?'Cancel selection':'Select songs'}
              </button>
            </div>
          )}

"""
    s = replace_once(s, anchor, select_button + anchor, "Recently Deleted selection button")

    # Show current folder or playlist name above the toolbar.
    anchor = """          <div className="toolbar">"""
    heading = """          <div className="im-library-heading">
            <p className="eyebrow">YOUR MUSIC LIBRARY</p>
            <h1>{heading}</h1>
          </div>

"""
    s = replace_once(s, anchor, heading + anchor, "Library heading")

    # Allow selecting deleted rows when selection mode is active.
    old = "{folder!=='trash'&&selectionMode&&("
    s = replace_once(s, old, "{selectionMode&&(", "Song selection checkbox visibility")

    # CSS additions.
    c += """

/* Library heading and Recently Deleted bulk selection */
.im-library-heading{margin:0 0 22px}
.im-library-heading .eyebrow{margin:0 0 7px}
.im-library-heading h1{margin:0;font-size:clamp(25px,3vw,34px);font-weight:750;color:#f7f3ff}
.im-trash-select-row{display:flex;justify-content:flex-end;margin:0 0 12px}
.im-trash-select-row button{padding:9px 15px;border:1px solid #465579;border-radius:10px;background:#202b46;color:#dce6ff}
.im-trash-select-row button:hover{background:#2b3a5d}
.im-bulk-toolbar{display:flex;align-items:center;gap:9px;flex-wrap:wrap;margin:12px 0 16px;padding:12px;border:1px solid #343d56;border-radius:12px;background:#171d2d}
.im-bulk-toolbar button{padding:8px 11px;border-radius:8px;background:#293653;color:#e5eaff}
.im-bulk-toolbar .im-bulk-delete{background:#632d42;color:#fff}
@media(max-width:600px){
  .im-library-heading{margin-bottom:16px}
  .im-bulk-toolbar{gap:7px;padding:10px}
  .im-bulk-toolbar button{font-size:12px;padding:8px}
}
"""
    main.write_text(s, encoding="utf-8")
    css.write_text(c, encoding="utf-8")
    print("Patch applied successfully.")

except Exception as e:
    shutil.copy2(backup / "main.jsx", main)
    shutil.copy2(backup / "style.css", css)
    print("PATCH STOPPED:", e)
    print("Original files restored from backup.")
    sys.exit(1)
