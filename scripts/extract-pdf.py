"""1000.pdf -> data/raw-words.json + data/pdf-issues.csv

PDF metni seçilebilir olduğu için OCR gerekmez (PyMuPDF ile okunur).
Her kayıt PDF'teki sırayla ve ham metin korunarak yazılır.

Kullanım:  py scripts/extract-pdf.py
"""
import csv
import json
import re
import sys
from pathlib import Path

import pymupdf

ROOT = Path(__file__).resolve().parent.parent
PDF = ROOT / "1000.pdf"
OUT = ROOT / "data" / "raw-words.json"
ISSUES = ROOT / "data" / "pdf-issues.csv"

ENTRY_RE = re.compile(r"^(\d{1,4})\.\s+(.*)$")


def read_lines():
    doc = pymupdf.open(PDF)
    for pno, page in enumerate(doc, start=1):
        for line in page.get_text().splitlines():
            yield pno, line.rstrip()


def main():
    entries = []
    cur = None
    for pno, line in read_lines():
        s = line.strip()
        if not s or s.startswith("YDS’DE EN ÇOK") or s.startswith("YDS'DE EN ÇOK"):
            continue
        m = ENTRY_RE.match(s)
        if m and (not entries or int(m.group(1)) == entries[-1]["no"] + 1 or cur is None):
            cur = {"no": int(m.group(1)), "page": pno, "lines": [m.group(2)]}
            entries.append(cur)
        elif cur is not None:
            cur["lines"].append(s)

    raw = []
    issues = []
    for e in entries:
        text = " ".join(e["lines"])
        text = re.sub(r"\s+", " ", text).strip()
        head, sep, meaning = text.partition(" = ")
        if not sep:
            head, sep, meaning = text.partition("=")
        if head.count("(") > head.count(")"):  # "treasure (trejı= )= hazine"
            m2 = re.match(r"^(.*?\))\s*=\s*(.*)$", text)
            if m2:
                head, meaning = m2.group(1), m2.group(2)
        rec = {
            "no": e["no"],
            "page": e["page"],
            "headword": head.strip(),
            "meaningRaw": meaning.strip(),
            "text": text,
        }
        raw.append(rec)
        if len(e["lines"]) > 1:
            issues.append((e["no"], head.strip(), "cok_satir", f"{len(e['lines'])} satıra bölünmüş, birleştirildi"))
        if not sep:
            issues.append((e["no"], head.strip(), "esittir_yok", "'=' ayıracı bulunamadı"))
        if re.search(r"\d+\.\s+\w+\s*=", meaning):
            issues.append((e["no"], head.strip(), "birlesik_kayit", "Anlam içinde başka bir numaralı kayıt olabilir"))
        if meaning.count("(") != meaning.count(")"):
            issues.append((e["no"], head.strip(), "parantez", "Açılan/kapanan parantez sayısı eşit değil"))

    # elle incelenerek bulunan sorunlar (manual-issues.csv: no,kelime,sorun,aciklama)
    manual = ROOT / "data" / "manual-issues.csv"
    if manual.exists():
        with manual.open(encoding="utf-8") as f:
            for row in csv.reader(f):
                if row and row[0].isdigit():
                    issues.append((int(row[0]), row[1], row[2], row[3]))

    # numara sürekliliği
    nos = [r["no"] for r in raw]
    for a, b in zip(nos, nos[1:]):
        if b != a + 1:
            issues.append((b, "", "numara_atlama", f"{a} → {b}"))

    # tekrar eden kelimeler
    seen = {}
    for r in raw:
        key = re.sub(r"\s*\(.*?\)\s*", " ", r["headword"].lower()).strip()
        key = key.split(" ")[0] if key else key
        full = r["headword"].lower()
        if full in seen:
            issues.append((r["no"], r["headword"], "tekrar", f"{seen[full]}. kayıtla aynı"))
        seen.setdefault(full, r["no"])

    OUT.write_text(json.dumps(raw, ensure_ascii=False, indent=1), encoding="utf-8")
    with ISSUES.open("w", encoding="utf-8-sig", newline="") as f:
        w = csv.writer(f)
        w.writerow(["no", "kelime", "sorun", "aciklama"])
        for row in sorted(issues, key=lambda x: (x[0], x[2])):
            w.writerow(row)
    print(f"kayit={len(raw)} sorun={len(issues)} ilk={nos[0]} son={nos[-1]}")


if __name__ == "__main__":
    sys.exit(main())
