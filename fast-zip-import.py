from pathlib import Path
from datetime import datetime
import shutil

p = Path("src/main.jsx")
s = p.read_text(encoding="utf-8")

start = s.find("  async function uploadFiles(")
end = s.find("  async function playSong(", start)

if start < 0 or end < 0:
    raise SystemExit("Could not safely locate uploadFiles/importZip. No changes made.")

backup = Path("backups") / ("before-fast-zip-import-" + datetime.now().strftime("%Y%m%d-%H%M%S"))
backup.mkdir(parents=True, exist_ok=True)
shutil.copy2(p, backup / "main.jsx")

replacement = r'''
  async function uploadFiles(fileList,destinationFolderId=null){
    if(!session)return;

    const files=Array.from(fileList||[]).filter(f=>audioTypes.has(extOf(f.name)));
    if(!files.length){
      setNotice('No supported audio files found.');
      return;
    }

    setBusy(true);
    let ok=0,duplicates=0,failed=0;

    try{
      // Prepare existing duplicate indexes once.
      const existingFingerprints=new Set();
      const existingNameSizes=new Set();

      songs.forEach(song=>{
        if(song.deleted_at)return;
        if(song.fingerprint)existingFingerprints.add(song.fingerprint);

        const sizePart=String(song.fingerprint||'').split(':')[1];
        if(song.filename && sizePart){
          existingNameSizes.add(
            `${song.filename.trim().toLowerCase()}:${sizePart}`
          );
        }
      });

      // Calculate SHA-256 hashes with four parallel workers.
      const hashes=new Array(files.length).fill('');
      let hashIndex=0;

      async function hashWorker(){
        while(true){
          const i=hashIndex++;
          if(i>=files.length)return;

          try{
            const digest=await crypto.subtle.digest(
              'SHA-256',
              await files[i].arrayBuffer()
            );
            hashes[i]=Array.from(new Uint8Array(digest))
              .map(b=>b.toString(16).padStart(2,'0'))
              .join('');
          }catch(e){
            console.warn('Hash failed:',files[i].name,e);
          }
        }
      }

      await Promise.all(
        Array.from({length:Math.min(4,files.length)},()=>hashWorker())
      );

      // Detect duplicates before starting uploads.
      const batchHashes=new Set();
      const batchNames=new Set();
      const candidates=[];

      files.forEach((file,i)=>{
        const hash=hashes[i];
        const nameKey=`${file.name.trim().toLowerCase()}:${file.size}`;
        const legacyFingerprint=`${file.name}:${file.size}:${file.lastModified}`;

        const duplicate=
          (hash && existingFingerprints.has(`sha256:${hash}`)) ||
          existingFingerprints.has(legacyFingerprint) ||
          existingNameSizes.has(nameKey) ||
          (hash && batchHashes.has(hash)) ||
          batchNames.has(nameKey);

        if(duplicate){
          duplicates++;
          return;
        }

        if(hash)batchHashes.add(hash);
        batchNames.add(nameKey);
        candidates.push({file,hash,legacyFingerprint});
      });

      // Upload and insert three songs at a time.
      let uploadIndex=0;
      let completed=0;

      async function uploadWorker(){
        while(true){
          const i=uploadIndex++;
          if(i>=candidates.length)return;

          const {file,hash,legacyFingerprint}=candidates[i];
          const id=crypto.randomUUID();
          const path=`${session.user.id}/${id}-${file.name.replace(/[^\w.() -]/g,'_')}`;

          try{
            const up=await supabase.storage.from('music').upload(path,file,{
              contentType:file.type||'application/octet-stream',
              upsert:false
            });

            if(up.error){
              failed++;
            }else{
              const row={
                id,
                user_id:session.user.id,
                title:titleOf(file.name),
                artist:null,
                album:null,
                filename:file.name,
                duration:0,
                folder_id:destinationFolderId||null,
                storage_path:path,
                fingerprint:hash?`sha256:${hash}`:legacyFingerprint,
                favorite:false,
                play_count:0
              };

              const ins=await supabase.from('songs').insert(row);

              if(ins.error){
                await supabase.storage.from('music').remove([path]);
                failed++;
              }else{
                ok++;
              }
            }
          }catch(error){
            console.error('Song upload failed:',file.name,error);
            failed++;
          }

          completed++;
          setNotice(`Importing songs... ${completed}/${candidates.length} processed`);
        }
      }

      await Promise.all(
        Array.from({length:Math.min(3,candidates.length)},()=>uploadWorker())
      );

      await loadLibrary();

      if(duplicates>0){
        setNotice(
          `Import complete: ${ok} uploaded, ${duplicates} duplicates skipped, ${failed} failed.`
        );
      }else{
        setNotice(`Import complete: ${ok} uploaded, ${failed} failed.`);
      }
    }catch(error){
      console.error('Bulk upload failed:',error);
      setNotice(`Import failed: ${error.message}`);
    }finally{
      setBusy(false);
    }
  }

  async function importZip(file){
    setBusy(true);

    try{
      const zip=await JSZip.loadAsync(file);
      const entries=Object.values(zip.files).filter(
        entry=>!entry.dir && audioTypes.has(extOf(entry.name))
      );

      const extracted=new Array(entries.length);
      let extractIndex=0;

      // Extract up to four ZIP entries simultaneously.
      async function extractWorker(){
        while(true){
          const i=extractIndex++;
          if(i>=entries.length)return;

          const entry=entries[i];
          const blob=await entry.async('blob');
          const filename=entry.name.split('/').pop();

          extracted[i]=new File(
            [blob],
            filename,
            {type:blob.type||'application/octet-stream'}
          );
        }
      }

      await Promise.all(
        Array.from({length:Math.min(4,entries.length)},()=>extractWorker())
      );

      if(!extracted.length){
        setNotice('No supported audio files found in this ZIP.');
        setBusy(false);
        return;
      }

      await uploadFiles(extracted,uploadFolderId||null);
    }catch(e){
      console.error('ZIP import failed:',e);
      setNotice(`Could not import ZIP: ${e.message}`);
      setBusy(false);
    }
  }

'''

s = s[:start] + replacement + s[end:]
p.write_text(s, encoding="utf-8")

print("Fast ZIP import patch applied.")
print("Backup:", backup)
