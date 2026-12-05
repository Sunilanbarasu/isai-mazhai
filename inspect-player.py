from pathlib import Path
s=Path("src/main.jsx").read_text(encoding="utf-8").splitlines()

for start,end in [(185,225),(380,430),(895,920)]:
    print(f"\n--- main.jsx lines {start}-{end} ---")
    for i in range(start-1,min(end,len(s))):
        print(f"{i+1}: {s[i]}")
