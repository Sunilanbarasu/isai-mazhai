from pathlib import Path
s=Path("src/main.jsx").read_text(encoding="utf-8-sig").splitlines()
for start,end in [(84,115),(432,475),(810,845)]:
    print(f"\n--- lines {start}-{end} ---")
    for i in range(start-1,min(end,len(s))):
        print(f"{i+1}: {s[i]}")
