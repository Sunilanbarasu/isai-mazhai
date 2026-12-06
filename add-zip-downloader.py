from pathlib import Path
from datetime import datetime
import shutil

p = Path("src/main.jsx")
s = p.read_text(encoding="utf-8")

old = """                <div className="im-studio-youtube">
                  <b>YouTube playlist</b>
                  <p>Playlist information can be added through the official YouTube Data API. This tool does not download or extract restricted YouTube streams.</p>
                </div>"""

new = """                <div className="im-studio-youtube">
                  <b>Zip folder downloader</b>
                  <p>Open the external downloader to prepare a ZIP folder. Import the downloaded ZIP into Isai Mazhai using the Import ZIP option above.</p>
                  <a
                    className="im-zip-downloader-link"
                    href="https://oneforalldownloader.com/"
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    Open Zip folder downloader ↗
                  </a>
                </div>"""

if s.count(old) != 1:
    raise SystemExit("Patch stopped: YouTube section not found exactly once.")

backup = Path("backups") / ("before-zip-downloader-" + datetime.now().strftime("%Y%m%d-%H%M%S"))
backup.mkdir(parents=True, exist_ok=True)
shutil.copy2(p, backup / "main.jsx")

s = s.replace(old, new, 1)
p.write_text(s, encoding="utf-8")

css = Path("src/style.css")
c = css.read_text(encoding="utf-8")
c += """
.im-zip-downloader-link{
  display:inline-flex;
  align-items:center;
  margin-top:10px;
  padding:9px 13px;
  border:1px solid #806ce0;
  border-radius:9px;
  background:#292344;
  color:#d8ceff;
  text-decoration:none;
  font-size:12px;
  font-weight:600;
}
.im-zip-downloader-link:hover{
  background:#3a315e;
}
"""
shutil.copy2(css, backup / "style.css")
css.write_text(c, encoding="utf-8")

print("Zip folder downloader link added.")
print("Backup:", backup)
