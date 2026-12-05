from pathlib import Path

p = Path("src/main.jsx")
s = p.read_text(encoding="utf-8")

if "from 'qrcode.react'" not in s:
    s = s.replace(
        "import JSZip from 'jszip';",
        "import JSZip from 'jszip';\nimport { QRCodeSVG } from 'qrcode.react';"
    )

if "const [shareText,setShareText]" not in s:
    anchor = "  const [playlistName,setPlaylistName]=useState('');"
    assert anchor in s, "Could not find playlist state location"
    s = s.replace(anchor, anchor + "\n  const [shareText,setShareText]=useState('');", 1)

if "function preparePlaylistShare(p)" not in s:
    anchor = "  async function savePlaylistRename(){"
    assert anchor in s, "Could not find playlist rename function"
    fn = r'''
  function preparePlaylistShare(p){
    const ids=Array.isArray(p.song_ids)?p.song_ids:[];
    const tracks=songs.filter(song=>ids.includes(song.id));
    const content=[
      'Isai Mazhai - Playlist',
      `Playlist: ${p.name}`,
      `Songs: ${tracks.length}`,
      '',
      ...tracks.map((song,index)=>
        `${index+1}. ${song.title}${song.artist?' - '+song.artist:''}`
      ),
      '',
      'Shared from Isai Mazhai'
    ].join('\n');
    setShareText(content);
    setDialog({type:'playlistShare',playlist:p});
  }

'''
    s = s.replace(anchor, fn + anchor, 1)

button_anchor = '''            <button className="danger-action"
onClick={()=>deletePlaylist(dialog.playlist)}><Trash2 size={16}/> Delete
playlist (songs stay safe)</button>'''
if "Share playlist & QR" not in s:
    assert button_anchor in s, "Could not find playlist menu button location"
    s = s.replace(
        button_anchor,
        '''            <button onClick={()=>preparePlaylistShare(dialog.playlist)}><ListMusic size={16}/> Share playlist & QR</button>
''' + button_anchor,
        1
    )

dialog_anchor = '''          {dialog.type==='playlistMenu'&&<>
            <h3>Playlist: {dialog.playlist.name}</h3>
            <input value={dialogText} onChange={e=>setDialogText(e.target.value)} placeholder="Playlist name"/>
            <div className="modal-buttons"><button onClick={()=>setDialog(null)}>Cancel</button><button className="primary" onClick={savePlaylistRename}><Pencil size={15}/> Rename</button></div>
            <button className="danger-action" onClick={()=>deletePlaylist(dialog.playlist)}><Trash2 size={16}/> Delete playlist (songs stay safe)</button>
          </>}'''

if "dialog.type==='playlistShare'" not in s:
    # Match the actual playlist-menu block even if the source wraps JSX across lines.
    import re
    pattern = re.compile(r"          \{dialog\.type==='playlistMenu'&&<>.*?          </>\}", re.S)
    match = pattern.search(s)
    assert match, "Could not find playlist menu dialog block"
    share_dialog = r'''
          {dialog.type==='playlistShare'&&<>
            <h3>Share playlist</h3>
            <p className="share-description">{dialog.playlist.name} · {Array.isArray(dialog.playlist.song_ids)?dialog.playlist.song_ids.length:0} songs</p>
            <div className="qr-share-box">
              <QRCodeSVG value={shareText||'Isai Mazhai'} size={220} level="M" bgColor="#171e2b" fgColor="#f1f5f9"/>
            </div>
            <p className="share-description">Scan this QR code to read the playlist track list.</p>
            <textarea className="share-text" rows="7" readOnly value={shareText}/>
            <div className="modal-buttons">
              <button onClick={()=>setDialog(null)}>Close</button>
              <button onClick={async()=>{try{await navigator.clipboard.writeText(shareText);setNotice('Playlist details copied.')}catch(e){setNotice('Copy failed: '+e.message)}}}>Copy details</button>
              <button className="primary" onClick={async()=>{try{if(navigator.share){await navigator.share({title:'Isai Mazhai - '+dialog.playlist.name,text:shareText})}else{await navigator.clipboard.writeText(shareText);setNotice('Playlist details copied.')}}catch(e){if(e.name!=='AbortError')setNotice('Share failed: '+e.message)}}}>Share</button>
            </div>
          </>}
'''
    s = s[:match.end()] + "\n" + share_dialog + s[match.end():]

p.write_text(s, encoding="utf-8")
print("Playlist QR and sharing UI added.")
