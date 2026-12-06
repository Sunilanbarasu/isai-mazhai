from pathlib import Path
from datetime import datetime
import shutil
import sys

p = Path("src/main.jsx")
s = p.read_text(encoding="utf-8-sig")

backup = Path("backups") / ("before-zip-speed-" + datetime.now().strftime("%Y%m%d-%H%M%S"))
backup.mkdir(parents=True, exist_ok=True)
shutil.copy2(p, backup / "main.jsx")
print("Backup:", backup)

def change(old, new, label):
    global s
    count = s.count(old)
    if count != 1:
        raise RuntimeError(f"{label}: expected 1 match, found {count}")
    s = s.replace(old, new, 1)

try:
    # Increase simultaneous uploads from 3 to 6.
    change(
        "Array.from({length:Math.min(3,candidates.length)},()=>uploadWorker())",
        "Array.from({length:Math.min(6,candidates.length)},()=>uploadWorker())",
        "Upload concurrency"
    )

    # Increase ZIP extraction workers from 4 to 6.
    change(
        "Array.from({length:Math.min(4,entries.length)},()=>extractWorker())",
        "Array.from({length:Math.min(6,entries.length)},()=>extractWorker())",
        "ZIP extraction concurrency"
    )

    # Show ZIP extraction progress.
    change(
        """      const extracted=new Array(entries.length);
      let extractIndex=0;""",
        """      const extracted=new Array(entries.length);
      let extractIndex=0;
      let extractedCount=0;
      setNotice(`ZIP found ${entries.length} audio files. Extracting...`);""",
        "Extraction progress setup"
    )

    change(
        """          extracted[i]=new File(
            [blob],
            filename,
            {type:blob.type||'application/octet-stream'}
          );""",
        """          extracted[i]=new File(
            [blob],
            filename,
            {type:blob.type||'application/octet-stream'}
          );

          extractedCount++;
          setNotice(`Extracting ZIP... ${extractedCount}/${entries.length} songs`);""",
        "Extraction progress update"
    )

    p.write_text(s, encoding="utf-8")
    print("ZIP speed optimisation applied successfully.")

except Exception as e:
    shutil.copy2(backup / "main.jsx", p)
    print("PATCH STOPPED:", e)
    print("Original file restored.")
    sys.exit(1)
