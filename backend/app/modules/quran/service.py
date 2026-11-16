"""Serves verses ONLY from a curated, human-verified dataset (app/data/quran_verses.json).

The shipped file is intentionally empty: verses must be entered and checked against a
trusted source (e.g. a Tanzil/Quran.com export reviewed by someone who reads Arabic).
Each entry: {"surah": int, "surah_name": str, "ayah": int, "arabic": str,
             "translation": str, "translation_source": str, "verified": true}
Entries without "verified": true are ignored.
"""
import json
from datetime import date
from pathlib import Path

_FILE = Path(__file__).resolve().parents[2] / "data" / "quran_verses.json"


def load_verses() -> list[dict]:
    try:
        items = json.loads(_FILE.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return []
    return [v for v in items if v.get("verified") is True and v.get("arabic") and v.get("translation")]


def verse_for_day(day: date) -> dict | None:
    verses = load_verses()
    return verses[day.toordinal() % len(verses)] if verses else None
