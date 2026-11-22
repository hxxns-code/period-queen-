"""Builds app/data/quran_verses.json from two INDEPENDENT sources and refuses to mark a verse verified unless they agree.

Primary (shipped text):  quran-json 3.1.2 (npm, CC BY 4.0). Arabic Uthmani text and the English translation come from
                         The Noble Qur'an Encyclopedia (quranenc.com), which allows verbatim republication with credit.
Cross-check (not shipped): fawazahmed0/quran-api editions ara-quranuthmanihaf and eng-ummmuhammad (Saheeh International).

Checks per verse: Arabic letters (diacritics and orthographic variants removed) must be identical in both sources; the English
must be >= 0.97 similar after removing punctuation. Anything that fails is dropped, not "fixed".
This is a mechanical agreement check between two datasets. It is NOT a scholarly review. Have someone who reads Arabic look at the
final file once (it is short).

Usage (needs internet):  python scripts/build_quran_dataset.py
Offline: pass --primary-dir (the unpacked quran-json package/dist) and --secondary-ara / --secondary-eng JSON files.
"""
import argparse
import difflib
import hashlib
import io
import json
import re
import sys
import tarfile
import unicodedata
import urllib.request
from datetime import datetime, timezone
from pathlib import Path

NPM_TARBALL = "https://registry.npmjs.org/quran-json/-/quran-json-3.1.2.tgz"
FAWAZ = "https://raw.githubusercontent.com/fawazahmed0/quran-api/1/editions/{}.json"

# (surah, first ayah, last ayah) chosen for comfort/encouragement. Every one is printed during the build for human review.
REFERENCES = [
    (94, 1, 6), (13, 28, 28), (2, 153, 153), (2, 286, 286), (3, 139, 139), (20, 25, 28), (93, 3, 5),
    (39, 53, 53), (2, 152, 152), (14, 7, 7), (16, 128, 128), (3, 173, 173), (2, 186, 186), (20, 114, 114),
    (25, 74, 74), (39, 10, 10), (2, 45, 45), (12, 86, 86), (21, 87, 88), (2, 201, 201),
]


def skeleton(t: str) -> str:
    t = "".join(c for c in unicodedata.normalize("NFD", t) if unicodedata.category(c) != "Mn").replace("ـ", "")
    for a in "أإآٱ":
        t = t.replace(a, "ا")
    t = t.replace("ى", "ي").replace("ة", "ه").replace("ؤ", "و").replace("ئ", "ي")
    return re.sub(r"[^\u0600-\u06FF]", "", t)


def en_norm(t: str) -> str:
    return re.sub(r"[^a-z0-9 ]", "", re.sub(r"\s+", " ", t.lower().replace("[", "").replace("]", "")))


def fetch(url: str) -> bytes:
    with urllib.request.urlopen(url, timeout=60) as r:  # noqa: S310 (fixed https URLs)
        return r.read()


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", default=str(Path(__file__).resolve().parents[1] / "app" / "data" / "quran_verses.json"))
    ap.add_argument("--primary-dir"); ap.add_argument("--secondary-ara"); ap.add_argument("--secondary-eng")
    args = ap.parse_args()

    if args.primary_dir:
        base = Path(args.primary_dir)
        ar_raw, en_raw = (base / "quran.json").read_bytes(), (base / "quran_en.json").read_bytes()
        pkg_sha = "local"
    else:
        tgz = fetch(NPM_TARBALL)
        pkg_sha = hashlib.sha256(tgz).hexdigest()
        tf = tarfile.open(fileobj=io.BytesIO(tgz))
        ar_raw, en_raw = (tf.extractfile(f"package/dist/{n}").read() for n in ("quran.json", "quran_en.json"))
    s_ara = Path(args.secondary_ara).read_bytes() if args.secondary_ara else fetch(FAWAZ.format("ara-quranuthmanihaf"))
    s_eng = Path(args.secondary_eng).read_bytes() if args.secondary_eng else fetch(FAWAZ.format("eng-ummmuhammad"))

    P_ar, P_en = json.loads(ar_raw), json.loads(en_raw)
    names = {c["id"]: (c["transliteration"], c["name"], c["total_verses"]) for c in P_ar}
    pa = {(c["id"], v["id"]): v["text"] for c in P_ar for v in c["verses"]}
    pe = {(c["id"], v["id"]): v["translation"] for c in P_en for v in c["verses"]}
    sa = {(v["chapter"], v["verse"]): v["text"] for v in json.loads(s_ara)["quran"]}
    se = {(v["chapter"], v["verse"]): v["text"] for v in json.loads(s_eng)["quran"]}
    assert len(pa) == len(sa) == len(pe) == len(se) == 6236, "unexpected verse counts"

    out, failed = [], []
    for surah, a0, a1 in REFERENCES:
        if not (1 <= surah <= 114 and 1 <= a0 <= a1 <= names[surah][2]):
            failed.append((surah, a0, a1, "reference out of range")); continue
        keys = [(surah, n) for n in range(a0, a1 + 1)]
        ar_ok = all(skeleton(pa[k]) == skeleton(sa[k]) for k in keys)
        ar_exact = all(unicodedata.normalize("NFD", pa[k]) == unicodedata.normalize("NFD", sa[k]) for k in keys)  # same marks; only Unicode encoding conventions differ
        sim = min(difflib.SequenceMatcher(None, en_norm(pe[k]), en_norm(se[k])).ratio() for k in keys)
        if not ar_ok or sim < 0.97:
            failed.append((surah, a0, a1, f"sources disagree (arabic_ok={ar_ok}, english_similarity={sim:.2f})")); continue
        out.append({
            "surah": surah, "surah_name": names[surah][0], "surah_name_arabic": names[surah][1], "ayah_start": a0, "ayah_end": a1,
            "arabic": " ".join(pa[k] for k in keys), "translation": " ".join(pe[k] for k in keys), "translation_name": "Saheeh International",
            "verified": True,
            "verification": {"method": "two independent datasets agree", "arabic_letters_identical": True, "arabic_identical_incl_diacritics_after_unicode_normalisation": ar_exact, "english_similarity": round(sim, 3)},
        })
    doc = {
        "dataset": {
            "built_at": datetime.now(timezone.utc).strftime("%Y-%m-%d"), "builder": "backend/scripts/build_quran_dataset.py",
            "arabic": "Uthmani text, The Noble Qur'an Encyclopedia (quranenc.com), via quran-json 3.1.2",
            "translation": "English, Saheeh International, as published by The Noble Qur'an Encyclopedia (quranenc.com), via quran-json 3.1.2",
            "package_licence": "CC BY 4.0 (quran-json). Source texts keep their own terms: verbatim republication with credit (quranenc.com).",
            "primary_package_sha256": pkg_sha,
            "cross_check": "fawazahmed0/quran-api: ara-quranuthmanihaf, eng-ummmuhammad (not shipped)",
            "review_status": "mechanically cross-checked only; not reviewed by a scholar",
        },
        "verses": out,
    }
    Path(args.out).write_text(json.dumps(doc, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    for v in out:
        print(f"{v['surah']}:{v['ayah_start']}-{v['ayah_end']} {v['surah_name']}: {v['translation'][:110]}")
    for f in failed:
        print("DROPPED", f, file=sys.stderr)
    print(f"wrote {len(out)} verses to {args.out}; dropped {len(failed)}")
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
