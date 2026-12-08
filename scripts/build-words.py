"""data/raw-words.json + data/src/pack-NN.txt -> data/words.json

Paket dosyası biçimi (her kelime bir blok):

    @12 V                     -> PDF no + tür kodu (V N A D C P K)
    ph /əˈkɒm.ə.deɪt/         -> IPA
    ok ı-KOM-ı-deyt           -> Türkçe okunuş (vurgulu hece BÜYÜK)
    hk KOMODİN                -> çağrışım (mnemonicHook)
    wk ALT1 ; ALT2            -> (ops.) zayıf çağrışım alternatifleri -> hookWeak=true
    ms KOMODİN'in ...         -> çağrışım cümlesi
    en ...                    -> exampleEn
    tr ...                    -> exampleTr
    sy put up ; house         -> eş anlamlılar (PDF'tekiler otomatik eklenir; '-x' ile PDF'ten geleni çıkar)
    an evict                  -> zıt anlamlılar
    ti ...                    -> examTip
    sx ...                    -> (ops.) suffixRule
    sc ...                    -> sceneEn
    em 🛏️                     -> emoji
    co #f59e0b                -> (ops.) accentColor
    wd earthquake             -> (ops.) kelime düzeltmesi (pdf-issues'ta gerekçesi olmalı)
    mn ...                    -> (ops.) anlam bölme düzeltmesi (yalnızca PDF metni, değiştirilmeden)
    cz ...                    -> (ops.) cümle tamamlamada boşluk bırakılacak tam ifade

Kullanım:  py scripts/build-words.py [--strict]
"""
import json
import re
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from pdfclean import split_headword, split_meaning  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent
RAW = ROOT / "data" / "raw-words.json"
SRC = ROOT / "data" / "src"
OUT = ROOT / "data" / "words.json"

POS = {
    "V": "Fiil (Verb)",
    "N": "İsim (Noun)",
    "A": "Sıfat (Adjective)",
    "D": "Zarf (Adverb)",
    "C": "Bağlaç",
    "P": "Edat",
    "K": "Kalıp",
}
PALETTE = ["#f59e0b", "#38bdf8", "#a78bfa", "#34d399", "#f472b6", "#fb923c",
           "#60a5fa", "#facc15", "#2dd4bf", "#e879f9", "#4ade80", "#f87171"]
KEYS = {"ph": "phonetic", "ok": "trPronunciation", "hk": "mnemonicHook", "ms": "mnemonicSentence",
        "en": "exampleEn", "tr": "exampleTr", "sy": "synonyms", "an": "antonyms", "ti": "examTip",
        "sx": "suffixRule", "sc": "sceneEn", "em": "emoji", "co": "accentColor", "wk": "hookAlternatives",
        "wd": "wordFix", "mn": "meaningFix", "cz": "cloze"}


def slug(s):
    tr = str.maketrans("çğıöşüâîûé’'", "cgiosuaiue--")
    s = s.lower().translate(tr)
    s = re.sub(r"[^a-z0-9]+", "-", s).strip("-")
    return s


def parse_packs():
    out = {}
    for f in sorted(SRC.glob("pack-*.txt")):
        cur = None
        for ln, line in enumerate(f.read_text(encoding="utf-8").splitlines(), 1):
            if not line.strip() or line.lstrip().startswith("#"):
                continue
            if line.startswith("@"):
                no, code = line[1:].split()
                if code not in POS:
                    raise SystemExit(f"{f.name}:{ln} bilinmeyen tür kodu {code}")
                cur = {"no": int(no), "pos": POS[code], "_file": f.name}
                if cur["no"] in out:
                    raise SystemExit(f"{f.name}:{ln} {no} iki kez yazılmış")
                out[cur["no"]] = cur
                continue
            key, _, val = line.partition(" ")
            if cur is None or key not in KEYS:
                raise SystemExit(f"{f.name}:{ln} anlaşılmayan satır: {line[:60]}")
            cur[KEYS[key]] = val.strip()
    return out


# ---- cümle tamamlama: kelimenin çekimli hâllerini bul ----
def inflections(w):
    forms = {w, w + "s", w + "es", w + "ed", w + "d", w + "ing", w + "ly"}
    if w.endswith("e"):
        forms |= {w[:-1] + "ing", w + "d", w + "s"}
    if w.endswith("y") and len(w) > 2 and w[-2] not in "aeiou":
        forms |= {w[:-1] + "ies", w[:-1] + "ied"}
    if re.search(r"[^aeiou][aeiou][bdgklmnprt]$", w):
        forms |= {w + w[-1] + "ed", w + w[-1] + "ing"}
    if w.endswith("ie"):
        forms.add(w[:-2] + "ying")
    return forms


def find_cloze(sentence, lemma):
    """Cümlede lemmanın (veya kalıbın ilk kelimesinin) çekimli hâlini bul."""
    toks = lemma.split()
    variants = []
    if len(toks) > 1:
        for f in inflections(toks[0]):
            variants.append(r"\b" + re.escape(f) + r"\b\s+" + r"\s+".join(re.escape(t) for t in toks[1:]) + r"\b")
    for f in sorted(inflections(toks[0]), key=len, reverse=True):
        variants.append(r"\b" + re.escape(f) + r"\b")
    for v in variants:
        m = re.search(v, sentence, flags=re.I)
        if m:
            return m.group(0)
    return None


def main():
    strict = "--strict" in sys.argv
    raw = json.loads(RAW.read_text(encoding="utf-8"))
    packs = parse_packs()
    words, warns, ids = [], [], {}
    for r in raw:
        no = r["no"]
        a = packs.get(no)
        if not a:
            continue
        display, lemma, pron = split_headword(r["headword"])
        if a.get("wordFix"):
            display = a["wordFix"]
            lemma = a["wordFix"].lower()
        m = split_meaning(r["meaningRaw"])
        meaning = a.get("meaningFix") or m["meaning"]
        meaning = meaning[:1].upper() + meaning[1:]

        base = slug(lemma)
        wid = base if base not in ids else f"{base}-{no}"
        ids[wid] = no
        fname = f"{no:03d}-{slug(display.split('(')[0]) or base}"

        syn_auth = [s.strip() for s in a.get("synonyms", "").split(";") if s.strip()]
        drop = {s[1:].strip().lower() for s in syn_auth if s.startswith("-")}
        syn_auth = [s for s in syn_auth if not s.startswith("-")]
        syn = []
        for s in m["pdfSynonyms"] + syn_auth:
            if s.lower() not in drop and s.lower() not in [x.lower() for x in syn] and s.lower() != lemma:
                syn.append(s)
        ant = [s.strip() for s in a.get("antonyms", "").split(";") if s.strip()]
        alts = [s.strip() for s in a.get("hookAlternatives", "").split(";") if s.strip()]

        gen = ["pos", "phonetic", "trPronunciation", "mnemonicHook", "mnemonicSentence", "exampleEn",
               "exampleTr", "examTip", "sceneEn", "emoji", "accentColor"]
        if ant:
            gen.append("antonyms")
        if syn_auth:
            gen.append("synonyms")
        if a.get("suffixRule"):
            gen.append("suffixRule")

        cloze = a.get("cloze") or find_cloze(a.get("exampleEn", ""), lemma)
        if cloze and cloze not in a.get("exampleEn", ""):
            warns.append(f"{no} {lemma}: cz ifadesi cümlede yok")
            cloze = None
        if not cloze:
            warns.append(f"{no} {lemma}: cümle tamamlamada bulunamadı (moddan atlanacak)")

        w = {
            "id": wid,
            "no": no,
            "pack": (no - 1) // 50 + 1,
            "word": display.upper(),
            "lemma": lemma,
            "pos": a["pos"],
            "phonetic": a.get("phonetic", ""),
            "trPronunciation": a.get("trPronunciation", ""),
            "meaning": meaning,
            "mnemonicHook": a.get("mnemonicHook", ""),
            "mnemonicSentence": a.get("mnemonicSentence", ""),
            "exampleEn": a.get("exampleEn", ""),
            "exampleTr": a.get("exampleTr", ""),
            "cloze": cloze,
            "synonyms": syn,
            "antonyms": ant,
            "examTip": a.get("examTip", ""),
            "suffixRule": a.get("suffixRule", ""),
            "sceneEn": a.get("sceneEn", ""),
            "emoji": a.get("emoji", "✨"),
            "accentColor": a.get("accentColor") or PALETTE[(no * 5) % len(PALETTE)],
            "image": f"assets/images/webp/{fname}.webp",
            "thumb": f"assets/images/thumb/{fname}.webp",
            "pdfMeaning": r["meaningRaw"],
            "pdfPronunciation": pron,
            "pdfExamples": m["pdfExamples"],
            "pdfRelated": m["pdfRelated"],
            "generated": gen,
            "hookWeak": bool(alts),
        }
        if alts:
            w["hookAlternatives"] = alts

        # kontroller
        for k in ("phonetic", "trPronunciation", "mnemonicHook", "mnemonicSentence", "exampleEn",
                  "exampleTr", "examTip", "sceneEn"):
            if not w[k]:
                warns.append(f"{no} {lemma}: '{k}' boş")
        n_en = len(w["exampleEn"].split())
        if not 12 <= n_en <= 22:
            warns.append(f"{no} {lemma}: exampleEn {n_en} kelime (12-22 olmalı)")
        n_sc = len(w["sceneEn"].split())
        if n_sc > 45:
            warns.append(f"{no} {lemma}: sceneEn {n_sc} kelime (en fazla 45)")
        if w["mnemonicHook"] and not w["mnemonicSentence"].upper().startswith(w["mnemonicHook"].split()[0].upper()[:3]):
            warns.append(f"{no} {lemma}: çağrışım cümlesi çağrışım kelimesiyle başlamıyor")
        words.append(w)

    OUT.write_text(json.dumps(words, ensure_ascii=False, indent=1), encoding="utf-8")
    weak = [w["word"] for w in words if w["hookWeak"]]
    print(f"words.json: {len(words)} kelime, hookWeak={len(weak)}, uyarı={len(warns)}")
    for x in warns:
        print("  ! " + x)
    if strict and warns:
        sys.exit(1)


if __name__ == "__main__":
    main()
