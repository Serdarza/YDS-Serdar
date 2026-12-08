"""YDS Serdar — kelime görsellerini Gemini görsel API'siyle üretir.

prompt = STYLE + " Scene: " + sceneEn + " " + AVOID   (scripts/image-prompt.txt)
Çıktı:   assets/images/original/NNN-kelime.png
İlerleme: scripts/progress.json (kaldığı yerden devam eder, üretilmişleri atlar)

API anahtarı: GEMINI_API_KEY ortam değişkeni ya da proje kökündeki .env dosyası:
    GEMINI_API_KEY=xxxxxxxx

Örnekler:
    py scripts/generate-images.py --dry-run --only abandon      # sadece prompt'u yazdır
    py scripts/generate-images.py --pack 1                      # 1. paket (1-50)
    py scripts/generate-images.py --start 51 --end 120
    py scripts/generate-images.py --only "abandon,absorb" --redo
Sonra:  py scripts/optimize-images.py
"""
import argparse
import base64
import json
import os
import sys
import time
import urllib.error
import urllib.request
from datetime import datetime
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
WORDS = ROOT / "data" / "words.json"
PROMPT = ROOT / "scripts" / "image-prompt.txt"
OUT = ROOT / "assets" / "images" / "original"
PROGRESS = ROOT / "scripts" / "progress.json"
DEFAULT_MODEL = "gemini-2.5-flash-image"
API = "https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent"
BATCH = 20


def load_env():
    env = ROOT / ".env"
    if env.exists():
        for line in env.read_text(encoding="utf-8").splitlines():
            line = line.strip()
            if line and not line.startswith("#") and "=" in line:
                k, v = line.split("=", 1)
                os.environ.setdefault(k.strip(), v.strip().strip('"').strip("'"))


def load_prompt_parts():
    style = avoid = ""
    for line in PROMPT.read_text(encoding="utf-8").splitlines():
        if line.startswith("STYLE:"):
            style = line[6:].strip()
        elif line.startswith("AVOID:"):
            avoid = line[6:].strip()
    if not style or not avoid:
        raise SystemExit("image-prompt.txt içinde STYLE: ve AVOID: satırları olmalı")
    return style, avoid


def build_prompt(word, style, avoid):
    return f"{style} Scene: {word['sceneEn']} {avoid}"


def out_path(word):
    # words.json'daki image yolu ile aynı ad: 001-abandon
    return OUT / (Path(word["image"]).stem + ".png")


def load_progress():
    if PROGRESS.exists():
        return json.loads(PROGRESS.read_text(encoding="utf-8"))
    return {"done": {}, "failed": {}}


def save_progress(p):
    PROGRESS.write_text(json.dumps(p, ensure_ascii=False, indent=1), encoding="utf-8")


def call_api(prompt, key, model, timeout=120):
    body = {
        "contents": [{"parts": [{"text": prompt}]}],
        "generationConfig": {"responseModalities": ["IMAGE"], "imageConfig": {"aspectRatio": "16:9"}},
    }
    req = urllib.request.Request(
        API.format(model=model),
        data=json.dumps(body).encode("utf-8"),
        headers={"Content-Type": "application/json", "x-goog-api-key": key},
        method="POST",
    )
    with urllib.request.urlopen(req, timeout=timeout) as r:
        data = json.loads(r.read().decode("utf-8"))
    for cand in data.get("candidates", []):
        for part in cand.get("content", {}).get("parts", []):
            inline = part.get("inlineData") or part.get("inline_data")
            if inline and inline.get("data"):
                return base64.b64decode(inline["data"])
    reason = data.get("promptFeedback") or [c.get("finishReason") for c in data.get("candidates", [])]
    raise RuntimeError(f"Yanıtta görsel yok: {reason}")


def select(words, a):
    sel = words
    if a.only:
        keys = {k.strip().lower() for k in a.only.split(",") if k.strip()}
        sel = [w for w in words if w["id"] in keys or w["lemma"] in keys or str(w["no"]) in keys]
    if a.pack:
        sel = [w for w in sel if w["pack"] == a.pack]
    if a.start:
        sel = [w for w in sel if w["no"] >= a.start]
    if a.end:
        sel = [w for w in sel if w["no"] <= a.end]
    return sel


def main():
    ap = argparse.ArgumentParser(description="YDS Serdar görsel üretici (Gemini)")
    ap.add_argument("--start", type=int, help="başlangıç kelime no")
    ap.add_argument("--end", type=int, help="bitiş kelime no")
    ap.add_argument("--pack", type=int, help="paket no (1-20)")
    ap.add_argument("--only", help='virgülle kelimeler/id/no: "abandon,absorb"')
    ap.add_argument("--redo", action="store_true", help="var olanları yeniden üret")
    ap.add_argument("--dry-run", action="store_true", help="API'yi çağırma, prompt'u yazdır")
    ap.add_argument("--model", default=os.environ.get("GEMINI_IMAGE_MODEL", DEFAULT_MODEL))
    ap.add_argument("--delay", type=float, default=6.0, help="istekler arası bekleme (sn)")
    ap.add_argument("--batch-pause", type=float, default=30.0, help="her 20 görselden sonra bekleme (sn)")
    a = ap.parse_args()

    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8")
    load_env()
    style, avoid = load_prompt_parts()
    words = json.loads(WORDS.read_text(encoding="utf-8"))
    sel = select(words, a)
    if not sel:
        raise SystemExit("Seçime uyan kelime yok.")

    prog = load_progress()
    todo = []
    for w in sel:
        if not a.redo and out_path(w).exists():
            continue
        todo.append(w)
    print(f"Seçilen: {len(sel)} · üretilecek: {len(todo)} · atlanan (zaten var): {len(sel) - len(todo)} · model: {a.model}")

    if a.dry_run:
        for w in todo or sel:
            print(f"\n--- {w['no']:03d} {w['word']} -> {out_path(w).relative_to(ROOT)}")
            print(build_prompt(w, style, avoid))
        return

    key = os.environ.get("GEMINI_API_KEY")
    if not key:
        raise SystemExit("GEMINI_API_KEY bulunamadı (ortam değişkeni veya .env).")
    OUT.mkdir(parents=True, exist_ok=True)

    ok = fail = 0
    for i, w in enumerate(todo, 1):
        name = Path(w["image"]).stem
        prompt = build_prompt(w, style, avoid)
        for attempt in range(1, 4):
            try:
                img = call_api(prompt, key, a.model)
                out_path(w).write_bytes(img)
                prog["done"][name] = {"at": datetime.now().isoformat(timespec="seconds"), "model": a.model}
                prog["failed"].pop(name, None)
                save_progress(prog)
                ok += 1
                print(f"[{i}/{len(todo)}] ✓ {name}")
                break
            except urllib.error.HTTPError as e:
                msg = f"HTTP {e.code}: {e.read().decode('utf-8', 'ignore')[:300]}"
                wait = 30 * attempt if e.code in (429, 500, 503) else 5 * attempt
            except Exception as e:  # noqa: BLE001
                msg = str(e)[:300]
                wait = 5 * attempt
            print(f"[{i}/{len(todo)}] ! {name} deneme {attempt}/3: {msg}")
            if attempt == 3:
                prog["failed"][name] = msg
                save_progress(prog)
                fail += 1
            else:
                time.sleep(wait)
        if i < len(todo):
            time.sleep(a.batch_pause if i % BATCH == 0 else a.delay)
    print(f"\nBitti: {ok} üretildi, {fail} başarısız. Şimdi: py scripts/optimize-images.py")


if __name__ == "__main__":
    main()
