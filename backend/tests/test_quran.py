import json
from datetime import date, timedelta

from app.modules.quran import service as q
from tests.conftest import login  # noqa: F401


def test_dataset_is_populated_and_every_entry_is_verified_and_complete():
    meta, verses = q.load_dataset()
    assert len(verses) >= 15 and meta["review_status"].startswith("mechanically")
    for v in verses:
        assert v["verified"] is True and v["arabic"] and v["translation"] and v["surah_name"]
        assert 1 <= v["surah"] <= 114 and 1 <= v["ayah_start"] <= v["ayah_end"]
        assert v["verification"]["arabic_letters_identical"] is True and v["verification"]["english_similarity"] >= 0.97
        assert any("\u0600" <= c <= "\u06ff" for c in v["arabic"])  # actual Arabic script, not placeholder text


def test_known_references_match_their_text():
    by = {(v["surah"], v["ayah_start"], v["ayah_end"]): v for v in q.load_verses()}
    assert "hardship" in by[(94, 1, 6)]["translation"] and by[(94, 1, 6)]["surah_name"] == "Ash-Sharh"
    assert "remembrance of Allah" in by[(13, 28, 28)]["translation"] and by[(13, 28, 28)]["surah_name"] == "Ar-Ra'd"
    assert "capacity" in by[(2, 286, 286)]["translation"] and by[(2, 286, 286)]["surah_name"] == "Al-Baqarah"
    assert "ease for me my task" in by[(20, 25, 28)]["translation"]


def test_reference_format():
    assert q.reference({"surah": 94, "ayah_start": 5, "ayah_end": 6}) == "94:5\u20136"
    assert q.reference({"surah": 13, "ayah_start": 28, "ayah_end": 28}) == "13:28"


def test_daily_selection_is_deterministic_and_covers_every_verse_before_repeating():
    n = len(q.load_verses())
    d0 = date(2026, 11, 1)
    assert q.verse_for_day(d0) == q.verse_for_day(d0)
    seen = [q.pick_index(d0 + timedelta(days=i), n) for i in range(n)]
    assert sorted(seen) == list(range(n))
    assert q.verse_for_day(d0)["reference"] != q.verse_for_day(d0 + timedelta(days=1))["reference"]


def test_unverified_or_incomplete_entries_are_ignored(tmp_path, monkeypatch):
    f = tmp_path / "v.json"
    f.write_text(json.dumps({"dataset": {}, "verses": [
        {"surah": 1, "surah_name": "X", "ayah_start": 1, "arabic": "ا", "translation": "t", "verified": False},
        {"surah": 1, "surah_name": "X", "ayah_start": 2, "arabic": "", "translation": "t", "verified": True},
        {"surah": 1, "surah_name": "X", "ayah_start": 3, "arabic": "ب", "translation": "t", "verified": True}]}), encoding="utf-8")
    monkeypatch.setattr(q, "_FILE", f)
    assert [v["ayah_start"] for v in q.load_verses()] == [3]
    monkeypatch.setattr(q, "_FILE", tmp_path / "missing.json")
    assert q.verse_for_day(date(2026, 1, 1)) is None


def test_api_returns_verse_with_attribution(authed):
    d = authed.get("/api/quran/daily").json()
    assert d["available"] is True
    v = d["verse"]
    assert v["reference"] and v["arabic"] and v["translation"] and "quranenc" in v["attribution"]["translation"]
    assert "CC BY" in v["attribution"]["licence"]
