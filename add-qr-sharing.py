from pathlib import Path
import re

p = Path("src/main.jsx")
s = p.read_text(encoding="utf-8")

# Add QR component import
if "QRCodeSVG" not in s:
    anchor = "import JSZip from 'jszip';"
    if anchor not in s:
        raise SystemExit("Could not find JSZip import. No changes made.")
    s = s.replace(anchor, anchor + "\nimport { QRCodeSVG } from 'qrcode.react';", 1)

# Add playlist share preparation function
if "function preparePlaylistShare" not in s:
    anchor = "  async function savePlaylistRename(){"
    function_code = '''
  function preparePlaylistShare(p){
    const items=(p.song_ids||[])
      .map(id=>songs.find(song=>song.id===id))
      .filter(Boolean);
    const list=items.length
      ? items.map((song,i)=>`${i+1}. ${song.title||song.filename}${song.artist?' — '+song.artist:''}`).join('\\\\n')
      : 'No songs in this playlist yet.';
    const content=`Isai Mazhai - ${p.name}\\\\n\\\\n${list}\\\\n\\\\nShared from Isai Mazhai`;
    setDialogText(content);
    setDialog({type:'playlistShare',playlist:p});
  }

  async function sharePlaylistContent(){
    try{
      if(navigator.share){
        await navigator.share({title:`Isai Mazhai - ${dialog?.playlist?.name||'Playlist'}`,text:dialogText});
      }else if(navigator.clipboard?.writeText){
        await navigator.clipboard.writeText(dialogText);
        setNotice('Playlist details copied.');
      }else{
        setNotice('Sharing is not supported in this browser.');
      }
    }catch(error){
      if(error?.name!=='AbortError')setNotice('Could not share playlist details.');
    }
  }

'''
    if anchor not in s:
        raise SystemExit("Could not find playlist rename function. No changes made.")
    s = s.replace(anchor, function_code + anchor, 1)

# Add share button to playlist menu
if "preparePlaylistShare(dialog.playlist)" not in s:
    anchor = '<h3>Playlist: {dialog.playlist.name}</h3>'
    replacement = anchor + '''
            <button className="share-playlist-action" onClick={()=>preparePlaylistShare(dialog.playlist)}><ListMusic size={16}/> Share playlist & QR code</button>'''
    if anchor not in s:
        raise SystemExit("Could not find playlist menu heading. No changes made.")
    s = s.replace(anchor, replacement, 1)

# Add QR sharing dialog
if "dialog.type==='playlistShare'" not in s:
    pattern = r"(\{dialog\.type==='playlistMenu'&&<>[\\s\\S]*?</>\\})"
    match = re.search(pattern, s)
    if not match:
        raise SystemExit("Could not find playlist menu dialog block. No changes made.")
    share_dialog = '''
          {dialog.type==='playlistShare'&&<>
            <h3>Share: {dialog.playlist.name}</h3>
            <p className="share-help">Scan this QR code to view the playlist details.</p>
            <div className="playlist-qr"><QRCodeSVG value={dialogText||'Isai Mazhai'} size={220} level="M" bgColor="#ffffff" fgColor="#111111" includeMargin={true}/></div>
            <textarea className="share-playlist-text" rows="7" readOnly value={dialogText}/>
            <div className="modal-buttons">
              <button onClick={()=>setDialog({type:'playlistMenu',playlist:dialog.playlist})}>Back</button>
              <button className="primary" onClick={sharePlaylistContent}>Copy / Share</button>
            </div>
          </>}
'''
    s = s[:match.end()] + "\n" + share_dialog + s[match.end():]

p.write_text(s, encoding="utf-8")
print("Playlist QR sharing code added.")
