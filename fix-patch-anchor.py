from pathlib import Path

p=Path("apply-crossfade-gapless.py")
s=p.read_text(encoding="utf-8-sig")

old='''anchor = '          <div className="player-tools">'
controls = '''
new='''anchor = '<div className="player-tools">'
controls = '''

if old not in s:
    raise SystemExit("Could not locate the old anchor in patch script.")

s=s.replace(old,new,1)

old2='''replace_once(anchor, controls+anchor, "player transition controls")'''
new2='''if anchor not in s:
    raise SystemExit("Player tools section not found. No source changes saved.")
s=s.replace(anchor, controls+anchor, 1)'''

if old2 not in s:
    raise SystemExit("Could not locate the player-controls insertion line.")

s=s.replace(old2,new2,1)
p.write_text(s,encoding="utf-8")
print("Patch script corrected.")
