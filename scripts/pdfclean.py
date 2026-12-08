"""PDF ham kaydını yapısal alanlara ayıran yardımcılar (anlamın kendisi DEĞİŞTİRİLMEZ,
yalnızca '(= ...)' eş anlamlılar, '(* ...)' örnekler ve '*** ...' türevler ayrılır)."""
import re

# Başlıktaki Türkçe okunuş ipucu: "violate (vayoleyt)", "genre (= canr)", "treasure (trejı= )"
EN_PARTICLES = {"of", "to", "with", "on", "in", "for", "from", "against", "about", "as", "at",
                "into", "between", "someone", "somebody", "something", "upon"}


def split_headword(head):
    """-> (display, lemma, pdfPronunciation)"""
    h = head.replace("*****", "").replace("…", "").strip()
    pron = ""
    m = re.search(r"\(([^)]*)\)?\s*$", h)
    if m:
        inner = m.group(1).replace("=", "").strip()
        words = inner.replace("/", " ").split()
        if inner and not all(w.lower() in EN_PARTICLES for w in words):
            pron = inner
            h = h[: m.start()].strip()
    h = h.replace("( ", "(").strip()
    display = h
    # lemma: parantezli edatları at, "somebody/something" yer tutucularını at
    lemma = re.sub(r"\([^)]*\)", " ", h)
    lemma = re.sub(r"\b(somebody|someone|something|one’s|one's)\b", " ", lemma, flags=re.I)
    lemma = re.sub(r"\s+", " ", lemma).strip().lower().rstrip("!").strip()
    return display, lemma, pron


def split_meaning(raw):
    """-> dict(meaning, pdfSynonyms, pdfExamples, pdfRelated, senses)"""
    s = raw.strip()
    related = []
    if "***" in s:
        parts = [p.strip() for p in s.split("***")]
        s = parts[0]
        related = [p for p in parts[1:] if p]
    examples = re.findall(r"\(\s*\*\s*([^)]*?)\)?(?=\s*\(|\s*$|\))", s)
    examples = [e.strip() for e in examples if e.strip()]
    s = re.sub(r"\(\s*\*[^)]*\)?", " ", s)
    s = re.sub(r"\*\s*[A-Z][^()]*", " ", s)  # "* I always associate ..." parantezsiz örnek
    syn = []
    for g in re.findall(r"\(\s*=\s*([^)]*)\)?", s):
        for w in re.split(r"[,/;]", g):
            w = w.strip().strip(".").strip()
            if w:
                syn.append(w)
    s = re.sub(r"\(\s*=[^)]*\)?", " ", s)
    s = re.sub(r"\((beside|next to)[^)]*\)", " ", s)
    # sayılı anlamlar
    senses = [x.strip(" ,;") for x in re.split(r"\(\d\)|\b\d-\s*", s) if x.strip(" ,;")]
    senses = [re.sub(r"\s+", " ", x).strip() for x in senses]
    meaning = " / ".join(senses)
    meaning = re.sub(r"\s+([,)])", r"\1", meaning)
    meaning = re.sub(r"\(\s+", "(", meaning)
    meaning = meaning.replace(" !", "").strip(" !")
    return {"meaning": meaning, "pdfSynonyms": syn, "pdfExamples": examples,
            "pdfRelated": related, "senses": senses}
