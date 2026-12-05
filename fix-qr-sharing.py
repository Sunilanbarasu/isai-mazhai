from pathlib import Path

p = Path("src/main.jsx")
s = p.read_text(encoding="utf-8")

def add_once(old, new, label):
    global s
    if new.strip() in s:
        print(label + ": already present")
        return
    if old not in s:
        raise SystemExit("STOP: Could not find anchor for " + label + ". Backup is safe.")
    s = s.replace(old, new, 1)
    print(label + ": inserted")

add_once(
    "import JSZip from 'jszip';",
    "import JSZip from 'jszip';\nimport { QRCodeSVG } from 'qrcode.react';",
    "QR import"
)

add_once(
    "  async function savePlaylistRename(){",
'''  function preparePlaylistShare(p){
    const items=(p.song_ids||[])
      .map(id=>songs.find(song=>song.id===id))
      .filter(Boolean);
    const list=items.length
      ? items.map((song,i)=>`${i+1}. ${song.title||song.filename}${song.artist?' - '+song.artist:''}`).join("\\n")
      : "No songs in this playlist yet.";
    const content=`Isai Mazhai - ${p.name}\\n\\n${list}\\n\\nShared from Isai Mazhai`;
    setDialogText(content);
    setDialog({type:"playlistShare",playlist:p});
  }

  async function sharePlaylistContent(){
    try{
      if(navigator.share){
        await navigator.share({
          title:`Isai Mazhai - ${dialog?.playlist?.name||"Playlist"}`,
          text:dialogText
        });
      }else if(navigator.clipboard?.writeText){
        await navigator.clipboard.writeText(dialogText);
        setNotice("Playlist details copied.");
      }else{
        setNotice("Sharing is not supported in this browser.");
      }
    }catch(error){
      if(error?.name!=="AbortError")setNotice("Could not share playlist details.");
    }
  }

  async function savePlaylistRename(){''',
    "Playlist sharing functions"
)

add_once(
    '<h3>Playlist: {dialog.playlist.name}</h3>',
    '''<h3>Playlist: {dialog.playlist.name}</h3>
            <button className="share-playlist-action" onClick={()=>preparePlaylistShare(dialog.playlist)}>
              <ListMusic size={16}/> Share playlist & QR code
            </button>''',
    "Playlist share button"
)

add_once(
    "          {dialog.type==='editSong'&&<>",
'''          {dialog.type==='playlistShare'&&<>
            <h3>Share: {dialog.playlist.name}</h3>
            <p className="share-help">Scan this QR code to view the playlist details.</p>
            <div className="playlist-qr">
              <QRCodeSVG value={dialogText||"Isai Mazhai"} size={220} level="M" bgColor="#ffffff" fgColor="#111111" includeMargin={true}/>
            </div>
            <textarea className="share-playlist-text" rows="7" readOnly value={dialogText}/>
            <div className="modal-buttons">
              <button onClick={()=>setDialog({type:"playlistMenu",playlist:dialog.playlist})}>Back</button>
              <button className="primary" onClick={sharePlaylistContent}>Copy / Share</button>
            </div>
          </>}

          {dialog.type==='editSong'&&<>''',
    "QR sharing dialog"
)

p.write_text(s, encoding="utf-8")
print("QR sharing patch saved.")
