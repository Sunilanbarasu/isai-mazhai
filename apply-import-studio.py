from pathlib import Path
from datetime import datetime
import shutil

main = Path("src/main.jsx")
css = Path("src/style.css")

s = main.read_text(encoding="utf-8")
c = css.read_text(encoding="utf-8")

# Verify FFmpeg engine files
for f in ["public/ffmpeg/ffmpeg-core.js", "public/ffmpeg/ffmpeg-core.wasm"]:
    if not Path(f).exists():
        raise SystemExit(f"Missing {f}. Copy the FFmpeg files first.")

# Make a fresh backup
backup = Path("backups") / ("before-import-studio-patch-" + datetime.now().strftime("%Y%m%d-%H%M%S"))
backup.mkdir(parents=True, exist_ok=True)
shutil.copy2(main, backup / "main.jsx")
shutil.copy2(css, backup / "style.css")
print("Backup:", backup)

def once(source, old, new, label):
    count = source.count(old)
    if count != 1:
        raise SystemExit(f"PATCH STOPPED: {label}: expected 1 match, found {count}")
    return source.replace(old, new, 1)

# 1. Import Studio state
s = once(
    s,
    "  const [uploadFolderId,setUploadFolderId]=useState('');",
    """  const [uploadFolderId,setUploadFolderId]=useState('');
  const [studioItems,setStudioItems]=useState([]);
  const [studioBusy,setStudioBusy]=useState(false);
  const [studioStatus,setStudioStatus]=useState('');
  const studioInput=useRef(null);
  const ffmpegRef=useRef(null);
  const ffmpegLoadedRef=useRef(false);""",
    "Import Studio state"
)

# 2. FFmpeg functions and file processing
s = once(
    s,
    "  async function playSong(song){",
    r'''
  async function getStudioFFmpeg(){
    if(ffmpegRef.current && ffmpegLoadedRef.current) return ffmpegRef.current;

    setStudioStatus('Loading video converter...');
    const { FFmpeg } = await import('@ffmpeg/ffmpeg');
    const ffmpeg = new FFmpeg();

    ffmpeg.on('progress', ({ progress }) => {
      setStudioStatus(`Converting video: ${Math.round((progress || 0) * 100)}%`);
    });

    await ffmpeg.load({
      coreURL: '/ffmpeg/ffmpeg-core.js',
      wasmURL: '/ffmpeg/ffmpeg-core.wasm'
    });

    ffmpegRef.current = ffmpeg;
    ffmpegLoadedRef.current = true;
    return ffmpeg;
  }

  async function prepareStudioFiles(fileList){
    const files = Array.from(fileList || []);
    if(!files.length) return;

    setStudioBusy(true);
    setStudioStatus('Preparing selected files...');

    const audioExts = new Set(['mp3','m4a','aac','wav','flac','ogg','opus']);
    const videoExts = new Set(['mp4','mov','mkv','webm','avi','mpeg','mpg','m4v']);
    const prepared = [];

    try{
      for(let index=0; index<files.length; index++){
        const file = files[index];
        const ext = extOf(file.name);
        const base = file.name.replace(/\.[^.]+$/, '');

        if(audioExts.has(ext)){
          prepared.push({
            id: crypto.randomUUID(),
            name: file.name,
            file,
            status: 'Ready'
          });
          continue;
        }

        if(!videoExts.has(ext)){
          setStudioStatus(`Skipped unsupported file: ${file.name}`);
          continue;
        }

        setStudioStatus(`Converting ${index + 1}/${files.length}: ${file.name}`);
        const ffmpeg = await getStudioFFmpeg();
        const { fetchFile } = await import('@ffmpeg/util');

        const inputName = `input_${index}.${ext}`;
        const outputName = `converted_${index}.mp3`;

        await ffmpeg.writeFile(inputName, await fetchFile(file));
        const result = await ffmpeg.exec([
          '-i', inputName,
          '-vn',
          '-codec:a', 'libmp3lame',
          '-q:a', '2',
          outputName
        ]);

        if(result !== 0) throw new Error(`Could not convert ${file.name}`);

        const data = await ffmpeg.readFile(outputName);
        const mp3 = new File(
          [data],
          `${base}.mp3`,
          { type: 'audio/mpeg' }
        );

        prepared.push({
          id: crypto.randomUUID(),
          name: mp3.name,
          file: mp3,
          status: 'Converted to MP3'
        });

        await ffmpeg.deleteFile(inputName).catch(()=>{});
        await ffmpeg.deleteFile(outputName).catch(()=>{});
      }

      setStudioItems(previous => [...previous, ...prepared]);
      setStudioStatus(
        prepared.length
          ? `${prepared.length} file(s) ready.`
          : 'No supported files were processed.'
      );
    }catch(error){
      console.error('Import Studio error:', error);
      setStudioStatus(`Processing failed: ${error.message}`);
    }finally{
      setStudioBusy(false);
    }
  }

  function downloadStudioItem(item){
    if(!item?.file) return;
    const objectUrl = URL.createObjectURL(item.file);
    const link = document.createElement('a');
    link.href = objectUrl;
    link.download = item.name;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(()=>URL.revokeObjectURL(objectUrl), 1500);
  }

  async function downloadStudioZip(){
    if(!studioItems.length) return;

    setStudioBusy(true);
    try{
      const zip = new JSZip();
      studioItems.forEach((item, index)=>{
        zip.file(item.name || `audio-${index + 1}.mp3`, item.file);
      });

      const blob = await zip.generateAsync({ type: 'blob' });
      const objectUrl = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = objectUrl;
      link.download = 'isai-mazhai-imports.zip';
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(()=>URL.revokeObjectURL(objectUrl), 1500);
      setStudioStatus('ZIP download started.');
    }catch(error){
      setStudioStatus(`ZIP failed: ${error.message}`);
    }finally{
      setStudioBusy(false);
    }
  }

  async function saveStudioToLibrary(){
    const files = studioItems.map(item=>item.file).filter(Boolean);
    if(!files.length) return;
    await uploadFiles(files, uploadFolderId || null);
    setStudioItems([]);
    setStudioStatus('Library upload completed. Check the upload result above.');
  }

  async function playSong(song){''',
    "Import Studio functions"
)

# 3. Add Import Studio interface inside existing Add Songs panel
s = once(
    s,
    '              <p className="im-upload-help">Duplicate songs are skipped. Your existing copy is kept safe.</p>',
    '''              <section className="im-import-studio">
                <div className="im-import-title">
                  <div>
                    <p className="eyebrow">MEDIA TOOLS</p>
                    <h3>Import Studio</h3>
                    <p>Convert videos to MP3, download files or save them to your library.</p>
                  </div>
                  <span className="im-import-tag">BETA</span>
                </div>

                <input
                  ref={studioInput}
                  hidden
                  type="file"
                  multiple
                  accept="audio/*,video/*,.mkv,.webm,.avi,.mov"
                  onChange={e=>{
                    prepareStudioFiles(e.target.files);
                    e.target.value='';
                  }}
                />

                <button
                  type="button"
                  className="im-studio-select"
                  onClick={()=>studioInput.current?.click()}
                  disabled={studioBusy || busy}
                >
                  <Upload size={17}/>
                  Choose audio or video files
                </button>

                {studioStatus && <p className="im-studio-status">{studioStatus}</p>}

                {studioItems.length > 0 && (
                  <>
                    <div className="im-studio-list">
                      {studioItems.map(item=>(
                        <div className="im-studio-item" key={item.id}>
                          <div className="im-studio-file">
                            <b>{item.name}</b>
                            <small>{item.status} · {(item.file.size / 1048576).toFixed(2)} MB</small>
                          </div>
                          <button type="button" onClick={()=>downloadStudioItem(item)} disabled={studioBusy}>
                            Download
                          </button>
                          <button
                            type="button"
                            className="im-studio-remove"
                            onClick={()=>setStudioItems(old=>old.filter(x=>x.id!==item.id))}
                            disabled={studioBusy}
                            aria-label={`Remove ${item.name}`}
                          >
                            <X size={15}/>
                          </button>
                        </div>
                      ))}
                    </div>

                    <div className="im-studio-actions">
                      <button type="button" onClick={downloadStudioZip} disabled={studioBusy}>
                        Download all as ZIP
                      </button>
                      <button type="button" className="primary" onClick={saveStudioToLibrary} disabled={studioBusy || busy}>
                        Save to music library
                      </button>
                      <button type="button" onClick={()=>setStudioItems([])} disabled={studioBusy}>
                        Clear
                      </button>
                    </div>
                  </>
                )}

                <div className="im-studio-youtube">
                  <b>YouTube playlist</b>
                  <p>Playlist information can be added through the official YouTube Data API. This tool does not download or extract restricted YouTube streams.</p>
                </div>
              </section>

              <p className="im-upload-help">Duplicate songs are skipped. Your existing copy is kept safe.</p>''',
    "Import Studio interface"
)

# 4. Add isolated CSS
c += r'''

/* ISAI MAZHAI IMPORT STUDIO */
.im-import-studio{
  margin-top:20px;
  padding:16px;
  border:1px solid #343d56;
  border-radius:14px;
  background:#121827;
  color:#edf1ff;
}
.im-import-title{
  display:flex;
  align-items:flex-start;
  justify-content:space-between;
  gap:12px;
  margin-bottom:14px;
}
.im-import-title h3{
  margin:3px 0 5px;
  font-size:19px;
}
.im-import-title p{
  margin:0;
  color:#aab4cc;
  font-size:12px;
  line-height:1.5;
}
.im-import-tag{
  padding:5px 8px;
  border-radius:7px;
  background:#292344;
  color:#c9b8ff;
  font-size:10px;
  font-weight:700;
}
.im-studio-select,
.im-studio-actions button,
.im-studio-item button{
  display:inline-flex;
  align-items:center;
  justify-content:center;
  gap:7px;
  border:1px solid #465474;
  border-radius:9px;
  padding:10px 12px;
  background:#202b43;
  color:#f1f4ff;
  cursor:pointer;
  font-size:12px;
}
.im-studio-select{
  width:100%;
  min-height:44px;
}
.im-studio-select:disabled,
.im-studio-actions button:disabled,
.im-studio-item button:disabled{
  opacity:.5;
  cursor:wait;
}
.im-studio-status{
  margin:12px 0;
  color:#c9b8ff;
  font-size:12px;
}
.im-studio-list{
  display:grid;
  gap:8px;
  margin-top:14px;
}
.im-studio-item{
  display:flex;
  align-items:center;
  gap:8px;
  min-width:0;
  padding:10px;
  border:1px solid #303b55;
  border-radius:10px;
  background:#192236;
}
.im-studio-file{
  display:grid;
  flex:1;
  min-width:0;
  gap:4px;
}
.im-studio-file b{
  overflow-wrap:anywhere;
  font-size:12px;
}
.im-studio-file small{
  color:#9ca9c4;
  font-size:10px;
}
.im-studio-item .im-studio-remove{
  padding:8px;
}
.im-studio-actions{
  display:flex;
  flex-wrap:wrap;
  gap:8px;
  margin-top:12px;
}
.im-studio-actions .primary{
  background:#6550c8;
  border-color:#806ce0;
}
.im-studio-youtube{
  margin-top:16px;
  padding-top:13px;
  border-top:1px solid #303b55;
}
.im-studio-youtube b{
  font-size:12px;
}
.im-studio-youtube p{
  margin:5px 0 0;
  color:#aab4cc;
  font-size:11px;
  line-height:1.5;
}
@media(max-width:600px){
  .im-import-studio{padding:12px}
  .im-studio-item{flex-wrap:wrap}
  .im-studio-file{flex-basis:100%}
  .im-studio-actions button{flex:1}
}
'''

main.write_text(s, encoding="utf-8")
css.write_text(c, encoding="utf-8")
print("Import Studio patch applied.")
