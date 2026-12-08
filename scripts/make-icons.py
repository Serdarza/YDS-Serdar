"""assets/icons/icon.svg -> 192, 512, maskable-512, apple-touch-icon (180) PNG.

SVG'yi başsız (headless) Chrome/Edge ile çizer; ek Python paketi gerekmez.
Kullanım:  py scripts/make-icons.py
"""
import os
import shutil
import subprocess
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
ICONS = ROOT / "assets" / "icons"
SVG = (ICONS / "icon.svg").read_text(encoding="utf-8")

BROWSERS = [
    r"C:\Program Files\Google\Chrome\Application\chrome.exe",
    r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe",
    "google-chrome", "chromium", "chromium-browser", "msedge",
]


def browser():
    for b in BROWSERS:
        if os.path.exists(b) or shutil.which(b):
            return b
    raise SystemExit("Chrome/Edge bulunamadı")


def render(out, size, pad=0.0, bg="#0b1530", radius=True):
    inner = int(size * (1 - 2 * pad))
    svg = SVG if radius else SVG.replace('rx="112"', 'rx="0"')
    html = f"""<!doctype html><html><head><style>
    html,body{{margin:0;width:{size}px;height:{size}px;overflow:hidden;background:{'transparent' if radius and not pad else bg}}}
    div{{width:{size}px;height:{size}px;display:grid;place-items:center}}
    svg{{width:{inner}px;height:{inner}px;display:block}}
    </style></head><body><div>{svg}</div></body></html>"""
    with tempfile.TemporaryDirectory() as td:
        p = Path(td) / "i.html"
        p.write_text(html, encoding="utf-8")
        subprocess.run([browser(), "--headless=new", "--disable-gpu", "--hide-scrollbars",
                        "--default-background-color=00000000", f"--window-size={size},{size}",
                        f"--screenshot={out}", p.as_uri()], check=True, capture_output=True, timeout=60)
    print("yazıldı:", out.relative_to(ROOT))


if __name__ == "__main__":
    render(ICONS / "icon-192.png", 192)
    render(ICONS / "icon-512.png", 512)
    # maskable: tam dolu zemin, içerik %80 güvenli alanda
    render(ICONS / "maskable-512.png", 512, pad=0.1, radius=False)
    # apple: iOS köşeleri kendisi yuvarlar -> köşesiz, dolu zemin
    render(ICONS / "apple-touch-icon.png", 180, radius=False)
