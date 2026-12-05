from pathlib import Path

p = Path("src/main.jsx")
s = p.read_text(encoding="utf-8")

old = next(
    (line for line in s.splitlines()
     if "{playlists.map(p=>" in line and "addSongToPlaylist" in line),
    None
)

if old is None:
    raise SystemExit("Playlist menu line not found. No changes made.")

new = '''                        {playlists.length ? playlists.map(p=>(
                          <button key={p.id} onClick={()=>{addSongToPlaylist(s,p,(p.song_ids||[]).includes(s.id));setMenuSong(null)}}>
                            {(p.song_ids||[]).includes(s.id)?'Remove from: ':'Add to: '}{p.name}
                          </button>
                        )) : (
                          <button onClick={()=>setNotice('Create a playlist using the New playlist box in the sidebar.')}>
                            No playlists yet — create one in the sidebar
                          </button>
                        )}'''

s = s.replace(old, new, 1)
p.write_text(s, encoding="utf-8")
print("Playlist menu updated successfully.")
