from pathlib import Path
s=Path("src/main.jsx").read_text(encoding="utf-8").splitlines()

for start,end in [(1,85),(345,395),(418,450)]:
    print(f"\n--- lines {start}-{end} ---")
    for i in range(start-1,min(end,len(s))):
        print(f"{i+1}: {s[i]}")
