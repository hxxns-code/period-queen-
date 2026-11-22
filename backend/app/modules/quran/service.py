"""Daily verse, served ONLY from the curated dataset app/data/quran_verses.json.

The dataset is produced by scripts/build_quran_dataset.py from two independent sources (see docs/quran-dataset.md for sources,
licences and what "verified" does and does not mean). Verses are never generated, edited or translated by this app.

Daily selection is deterministic: the same date gives the same verse on every device. A stride that is coprime to the number
of verses makes the order look varied while still showing every verse once before any repeats.
"""
import json
from datetime import date
from math import gcd
from pathlib import Path

_FILE = Path(__file__).resolve().parents[2] / "data" / "quran_verses.json"
_STRIDES = (7, 11, 13, 17, 19, 23)


def load_dataset() -> tuple[dict, list[dict]]:
    try:
        raw = json.loads(_FILE.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return {}, []
    meta, items = (raw.get("dataset", {}), raw.get("verses", [])) if isinstance(raw, dict) else ({}, raw)
    ok = [v for v in items if v.get("verified") is True and v.get("arabic") and v.get("translation")
          and isinstance(v.get("surah"), int) and isinstance(v.get("ayah_start"), int)]
    return meta, ok


def load_verses() -> list[dict]:
    return load_dataset()[1]


def pick_index(day: date, n: int) -> int:
    stride = next((s for s in _STRIDES if gcd(s, n) == 1), 1)
    return (day.toordinal() * stride) % n


def reference(v: dict) -> str:
    a0, a1 = v["ayah_start"], v.get("ayah_end", v["ayah_start"])
    return f"{v['surah']}:{a0}" if a0 == a1 else f"{v['surah']}:{a0}\u2013{a1}"


def verse_for_day(day: date) -> dict | None:
    meta, verses = load_dataset()
    if not verses:
        return None
    v = verses[pick_index(day, len(verses))]
    return {"surah": v["surah"], "surah_name": v["surah_name"], "surah_name_arabic": v.get("surah_name_arabic"), "ayah_start": v["ayah_start"],
            "ayah_end": v.get("ayah_end", v["ayah_start"]), "reference": reference(v), "arabic": v["arabic"], "translation": v["translation"],
            "translation_name": v.get("translation_name", ""), "attribution": {"arabic": meta.get("arabic"), "translation": meta.get("translation"),
            "licence": meta.get("package_licence"), "review_status": meta.get("review_status")}}
