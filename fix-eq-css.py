from pathlib import Path

css = Path("src/style.css")
styles = b"""

/* Equalizer popup */
.eq-open-button{padding:7px 13px;border:1px solid #52627b;border-radius:8px;background:#26364e;color:#f5f7ff;cursor:pointer}
.eq-modal-backdrop{position:fixed;inset:0;z-index:9999;background:#000a;display:flex;align-items:center;justify-content:center;padding:16px}
.eq-modal{width:min(440px,100%);background:#171e2b;color:#edf3ff;border:1px solid #394960;border-radius:16px;padding:18px;box-shadow:0 18px 60px #0009}
.eq-modal-title{display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:14px}
.eq-modal-title h3{margin:0;color:#fff}
.eq-modal-title button{background:#273449;color:#fff;border:1px solid #52627b;border-radius:7px;padding:7px 11px;cursor:pointer}
.eq-modal .eq-panel{margin:0}
"""

with css.open("ab") as f:
    f.write(styles)

print("Equalizer popup CSS added without changing existing CSS.")
