# Sayakat dataset

Attractions and lodgings of Kyrgyzstan used by the route planner.
The working files loaded by the API are `api/src/main/resources/data/pois.csv` and `lodgings.csv`.

## Pipeline

```bash
node dataset/scripts/fetch-osm.mjs          # 1. OpenStreetMap snapshot → raw/osm-raw.json
node dataset/scripts/build-candidates.mjs   # 2. Wikidata enrichment, classification → candidates/*.csv
# 3. manual review: fill the `review` column with keep / skip
node dataset/scripts/merge-approved.mjs     # 4. append approved rows to the working CSV files
```

`merge-approved.mjs --accept-suggested` also takes rows whose `suggest` is `keep` when `review` is empty.

### 1. Extraction (OpenStreetMap, Overpass API)

Objects inside the Kyrgyzstan boundary with a name and one of:

| OSM tags | Purpose |
|---|---|
| `tourism=attraction / viewpoint / museum` | attractions |
| `historic=*` (archaeological site, fort, caravanserai, tomb, ruins, …) | history |
| `natural=hot_spring / glacier / gorge / canyon / cave_entrance / arch / rock`, `waterway=waterfall` | nature |
| `natural=water` + `water=lake / reservoir` with a Wikidata link | notable lakes |
| `leisure=nature_reserve`, `boundary=protected_area / national_park` | parks and reserves |
| `amenity=marketplace` | bazaars |
| `amenity=place_of_worship`, `mountain_pass=yes` with a Wikidata link | notable sites |
| `tourism=guest_house / hostel / hotel / camp_site / alpine_hut / chalet` | lodging candidates |

Memorials and monuments without a Wikidata link are dropped (mostly local war memorials).

### 2. Enrichment (Wikidata)

For objects linked to Wikidata: English label, short description, image (P18, Wikimedia Commons),
elevation (P2044) and the number of Wikipedia language editions (sitelinks).

### 3. Derived attributes

| Field | Rule |
|---|---|
| category | from OSM tags, then name keywords (lake / gorge / waterfall / arashan …) |
| popularity 1–5 | Wikipedia sitelinks: none → 1, 1–2 → 2, 3–9 → 3, 10–29 → 4, 30+ → 5 |
| season | elevation ≥ 3000 m → Jul–Sep, ≥ 2500 m → Jun–Sep, ≥ 2000 m → May–Oct, else all year; glaciers Jul–Sep |
| visit duration | category default (viewpoint 30 min … hiking 5 h) |
| opening hours | `opening_hours` tag when it has a time range; museums 10–18 and bazaars 8–17 by default |
| entrance fee | `fee=no` → 0; museums 200 KGS, national parks / reserves 300 KGS (estimates) |
| region | nearest oblast centroid (approximate, check during review) |
| suggestion | `keep` for popularity ≥ 3, `maybe` for 2, `skip` for 1, `exists` if a dataset entry is within 1.5 km |

### 4. Manual review

Every merged row must be checked against at least one independent source (Google Maps, 2GIS,
official park or museum pages): coordinates, opening hours, entrance fee and season. Google Maps and 2GIS
are used only to verify facts by hand; their data is not copied in bulk (their terms forbid it).

## Current state

OSM snapshot of 2 December 2026: 3 348 objects → 601 attraction candidates and 1 418 lodging candidates.

| | Count |
|---|---:|
| Attractions in the dataset | 93 (46 manual + 47 from OSM) |
| Lodgings in the dataset | 171 (25 manual + 146 from OSM) |
| Attractions with a Wikimedia Commons photo | 14 |
| Manual coordinates corrected from OSM | 4 (Kegeti, Przhevalsky museum, Koshoi-Korgon, Kel-Suu) |

First-pass review decisions are stored in the `review` column of `candidates/poi-candidates.csv`.
Rejected on purpose: expedition-only sites (Engilchek glacier, Merzbacher lake, Khan-Tengri), strict nature reserves
closed to visitors, border crossings, duplicates of existing entries, minor village house-museums and objects with
generic or ambiguous names. About 200 rows remain as `maybe` for further review.

`api/src/test/java/kg/alatoo/sayakat/dataset/DatasetFilesTest.java` validates both working files on every build:
column count, unique ids, known categories, coordinates inside Kyrgyzstan, hours, seasons and popularity range.

## Licences

- OpenStreetMap data © OpenStreetMap contributors, ODbL 1.0 — attribution is shown on every map in the app.
- Wikidata content is CC0.
- Images are linked from Wikimedia Commons (not copied); each file keeps its own licence and author,
  shown on its Commons page.

## Files

| Path | Content |
|---|---|
| `raw/osm-raw.json` | Overpass snapshot with the fetch date |
| `raw/wikidata.json` | cached Wikidata fields |
| `candidates/poi-candidates.csv` | attraction candidates with suggestions, for review |
| `candidates/lodging-candidates.csv` | lodging candidates, for review |
