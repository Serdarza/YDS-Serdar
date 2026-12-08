"""original/*.png -> webp (800px, q75) + thumb (160px kare, q70) + manifest.json

- assets/images/original/NNN-kelime.png  (git'e girmez)
- assets/images/webp/NNN-kelime.webp     (kart görseli)
- assets/images/thumb/NNN-kelime.webp    (liste küçük resmi)
- assets/images/manifest.json            (uygulama yalnızca buradaki görselleri yükler -> 404 olmaz)

Ayrıca words.json'daki image/thumb yollarını doğrular, eksik görselleri raporlar.
Kullanım:  py scripts/optimize-images.py [--force]
Gerekli:   py -m pip install pillow
"""
import json
import sys
from pathlib import Path

from PIL import Image, ImageOps

ROOT = Path(__file__).resolve().parent.parent
IMG = ROOT / "assets" / "images"
ORIG, WEBP, THUMB = IMG / "original", IMG / "webp", IMG / "thumb"
WORDS = ROOT / "data" / "words.json"


def main():
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8")
    force = "--force" in sys.argv
    WEBP.mkdir(parents=True, exist_ok=True)
    THUMB.mkdir(parents=True, exist_ok=True)
    made = 0
    for src in sorted(list(ORIG.glob("*.png")) + list(ORIG.glob("*.jpg")) + list(ORIG.glob("*.webp"))):
        w_out, t_out = WEBP / (src.stem + ".webp"), THUMB / (src.stem + ".webp")
        if not force and w_out.exists() and t_out.exists() and w_out.stat().st_mtime >= src.stat().st_mtime:
            continue
        im = Image.open(src).convert("RGB")
        big = im.copy()
        big.thumbnail((800, 800 * im.height // im.width), Image.LANCZOS)
        big.save(w_out, "WEBP", quality=75, method=6)
        ImageOps.fit(im, (160, 160), Image.LANCZOS).save(t_out, "WEBP", quality=70, method=6)
        made += 1
        print("✓", src.stem)

    words = json.loads(WORDS.read_text(encoding="utf-8"))
    have, missing, bad = [], [], []
    for w in words:
        stem = Path(w["image"]).stem
        if Path(w["thumb"]).stem != stem or not w["image"].startswith("assets/images/webp/"):
            bad.append(w["id"])
        if (ROOT / w["image"]).exists() and (ROOT / w["thumb"]).exists():
            have.append(stem)
        else:
            missing.append(f"{w['no']:03d} {w['word']}")
    (IMG / "manifest.json").write_text(json.dumps({"images": have}, ensure_ascii=False, indent=1), encoding="utf-8")

    print(f"\nYeni işlenen: {made} · görseli olan: {len(have)}/{len(words)} · eksik: {len(missing)}")
    if bad:
        print("Hatalı yol:", ", ".join(bad))
    if missing:
        print("Eksik görseller:", ", ".join(missing[:40]) + (" …" if len(missing) > 40 else ""))
    print("manifest.json güncellendi. Yayınlamak için webp/ thumb/ ve manifest.json'ı commit edin.")


if __name__ == "__main__":
    main()
