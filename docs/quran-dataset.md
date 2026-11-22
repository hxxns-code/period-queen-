# Daily Quran verses: data, licences, verification

**What ships:** `backend/app/data/quran_verses.json`, 20 comfort and encouragement passages (single verses and short runs), each with Arabic (Uthmani script), the English translation (Saheeh International), surah name and number, and ayah range. The app never generates, edits or translates verses.

## Sources
| Part | Source | Terms |
|---|---|---|
| Arabic (Uthmani) and English (Saheeh International) | The Noble Qur'an Encyclopedia (quranenc.com), taken from the `quran-json` npm package v3.1.2 | package CC BY 4.0; QuranEnc permits republishing verbatim with credit |
| Cross-check only (not shipped) | `fawazahmed0/quran-api` editions `ara-quranuthmanihaf` (King Fahd Complex text) and `eng-ummmuhammad` (Saheeh International via tanzil.net) | not redistributed |

Credit is shown in the app under every verse ("sources and licence"). **Please read the current QuranEnc terms yourself before any public release.** This app is private and not distributed.

## What "verified" means here
`backend/scripts/build_quran_dataset.py` accepts a passage only if both sources agree: the Arabic letters must be identical (diacritics and orthographic variants ignored) and the English at least 97% similar. Result for the shipped file: all 20 pass; 6,236 of 6,236 verses agree between the two sources across the whole Quran (checked while building). Diacritic marks are identical after Unicode normalisation for 8 of 20; the other 12 differ only in mark conventions between the two editions. **This is a mechanical cross-check, not a scholarly review.** Ask someone who reads Arabic to look at the file once; each entry has `"verified": true` that you can set to `false` to hide it.

## Daily selection
Deterministic from the user's local date: `index = (days since year 1 × stride) mod n`, with a stride coprime to n, so every verse appears once before any repeats and every device shows the same verse for the same day.

## Rendering
`lang="ar" dir="rtl"`, Amiri Quran font bundled locally (OFL, via Fontsource), generous line height for diacritics.

## Adding or changing verses
Edit `REFERENCES` in the script and run `python scripts/build_quran_dataset.py` (needs internet; or pass local files, see its docstring). Read every printed translation before committing. Dropped entries are reported on stderr.
