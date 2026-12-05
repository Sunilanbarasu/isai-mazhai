from pathlib import Path
import re

p = Path("src/main.jsx")
s = p.read_text(encoding="utf-8-sig")

pattern = r":activePlaylist\?\.name\s*:folders\.find\(f=>`folder:\$\{f\.id\}`===folder\)\?\.name\|\|'Your Music';"

replacement = ": (activePlaylist?.name || folders.find(f=>`folder:${f.id}`===folder)?.name || 'Your Music');"

updated, count = re.subn(pattern, replacement, s)

if count != 1:
    print(f"Expected one heading expression, found {count}. No changes made.")
    raise SystemExit(1)

p.write_text(updated, encoding="utf-8")
print("Fixed the heading syntax.")
