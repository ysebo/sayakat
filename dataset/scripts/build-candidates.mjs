import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { distanceKm, nearestRegion, readCsv, slug, transliterate, wikidataEntities, writeCsv } from './lib.mjs'

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..')
const poisCsv = path.join(root, '..', 'api', 'src', 'main', 'resources', 'data', 'pois.csv')
const rawFile = path.join(root, 'raw', 'osm-raw.json')
const wikidataCache = path.join(root, 'raw', 'wikidata.json')
const candidatesDir = path.join(root, 'candidates')

const LODGING_TYPES = new Set(['guest_house', 'hostel', 'camp_site', 'alpine_hut', 'hotel', 'chalet', 'wilderness_hut'])
const LODGING_PRICE = { hotel: 3500, guest_house: 2000, chalet: 2500, hostel: 1200, camp_site: 800, alpine_hut: 1000, wilderness_hut: 500 }
const CITIES = [{ lat: 42.8746, lon: 74.5698 }, { lat: 40.5283, lon: 72.7985 }]
const RURAL_TYPES = new Set(['guest_house', 'camp_site', 'alpine_hut', 'chalet', 'wilderness_hut'])
const DURATION = { CITY: 120, MUSEUM: 90, HISTORY: 60, BAZAAR: 90, CULTURE: 45, VIEWPOINT: 30, LAKE: 180, NATURE: 150, HIKING: 300, HOT_SPRING: 150 }

const { elements, fetchedAt } = JSON.parse(fs.readFileSync(rawFile, 'utf8'))
const point = (e) => ({ lat: e.lat ?? e.center?.lat, lon: e.lon ?? e.center?.lon })

const wikidataIds = [...new Set(elements.map((e) => e.tags.wikidata).filter((id) => /^Q\d+$/.test(id ?? '')))]
let wikidata = fs.existsSync(wikidataCache) ? JSON.parse(fs.readFileSync(wikidataCache, 'utf8')) : {}
const missing = wikidataIds.filter((id) => !wikidata[id])
if (missing.length) {
  console.log(`fetching ${missing.length} Wikidata entities`)
  const entities = await wikidataEntities(missing)
  for (const [id, e] of Object.entries(entities)) {
    wikidata[id] = {
      labelEn: e.labels?.en?.value ?? null,
      labelRu: e.labels?.ru?.value ?? null,
      description: e.descriptions?.en?.value ?? null,
      image: e.claims?.P18?.[0]?.mainsnak?.datavalue?.value ?? null,
      elevation: Number(e.claims?.P2044?.[0]?.mainsnak?.datavalue?.value?.amount ?? NaN) || null,
      sitelinks: Object.keys(e.sitelinks ?? {}).length,
    }
  }
  fs.writeFileSync(wikidataCache, JSON.stringify(wikidata, null, 1))
}

function category(t) {
  const name = `${t.name ?? ''} ${t['name:en'] ?? ''}`.toLowerCase()
  if (t.natural === 'hot_spring' || /arashan|аршан|hot spring/.test(name)) return 'HOT_SPRING'
  if (t.natural === 'water' || /\b(lake|озеро)\b|-көл|-kul\b/.test(name)) return 'LAKE'
  if (t.tourism === 'museum') return 'MUSEUM'
  if (t.amenity === 'marketplace') return 'BAZAAR'
  if (t.tourism === 'viewpoint' || t.mountain_pass === 'yes') return 'VIEWPOINT'
  if (t.natural === 'glacier') return 'HIKING'
  if (t.historic) return 'HISTORY'
  if (t.amenity === 'place_of_worship') return 'CULTURE'
  if (t.waterway === 'waterfall' || t.natural || t.leisure === 'nature_reserve' || t.boundary) return 'NATURE'
  if (/ущел|gorge|canyon|каньон|водопад|waterfall|шаркыратма/.test(name)) return 'NATURE'
  return 'CULTURE'
}

function season(elevation, cat) {
  if (cat === 'HIKING' && !elevation) return [7, 9]
  if (!elevation) return [1, 12]
  if (elevation >= 3000) return [7, 9]
  if (elevation >= 2500) return [6, 9]
  if (elevation >= 2000) return [5, 10]
  return [1, 12]
}

function popularity(sitelinks, hasWikidata) {
  if (!hasWikidata) return 1
  if (sitelinks >= 30) return 5
  if (sitelinks >= 10) return 4
  if (sitelinks >= 3) return 3
  return 2
}

function hours(t, cat) {
  const m = /(\d{1,2}:\d{2})\s*-\s*(\d{1,2}:\d{2})/.exec(t.opening_hours ?? '')
  if (m) return [m[1].padStart(5, '0'), m[2].padStart(5, '0'), 'osm']
  if (cat === 'MUSEUM') return ['10:00', '18:00', 'default']
  if (cat === 'BAZAAR') return ['08:00', '17:00', 'default']
  return ['', '', '']
}

function cost(t, cat) {
  if (t.fee === 'no') return 0
  if (cat === 'MUSEUM') return 200
  if (t.leisure === 'nature_reserve' || t.boundary === 'national_park') return 300
  return 0
}

function tagsFor(t, cat, elevation) {
  const tags = new Set()
  if (['LAKE', 'VIEWPOINT', 'NATURE'].includes(cat)) tags.add('photo')
  if (elevation >= 2000 || cat === 'HIKING') tags.add('mountains')
  if (['NATURE', 'HIKING'].includes(cat)) tags.add('walking')
  if (t.historic === 'caravanserai' || t.historic === 'archaeological_site') tags.add('silk-road')
  if (cat === 'BAZAAR') tags.add('food')
  return [...tags].join(';')
}

const NOTABLE = [
  (t) => t.waterway === 'waterfall',
  (t) => ['hot_spring', 'cave_entrance', 'canyon', 'gorge', 'arch'].includes(t.natural),
  (t) => ['museum', 'viewpoint', 'attraction'].includes(t.tourism),
  (t) => ['archaeological_site', 'castle', 'fort', 'caravanserai', 'tomb', 'city_gate'].includes(t.historic),
  (t) => t.leisure === 'nature_reserve' || t.boundary === 'national_park',
]
const notable = (t) => NOTABLE.some((rule) => rule(t))

const GARBAGE = /^\d+$|degree|celsius|celcius|outside|inside|^["«]/i
const NOT_A_DESTINATION = /sanctuary|wildlife|game reserve|botanical|заказник|\bdam\b|плотина/i

const GENERIC_WORDS = new Set((
  'waterfall waterfalls sharkyratma vodopad small very big little second the lower upper point petroglyph petroglyphs '
  + 'petroglify petroglifs mosque church complex citadel grot cave caves peshchera termal thermal hot spring springs '
  + 'hotsprings istochnik goryachiy basseyn dlya kupaniya museum muzey muzeyi istoricheskiy istoriko kraevedcheskiy '
  + 'tarykh sanzhyra etnograficheskiy etnografiyalik historical ethnographik ethnographic history local lore regional '
  + 'fine arts of and multiply rock shelter fireplace old mill house dom temple buddhist fire medieval bath sela imeni im '
  + 'lednikovyy uchitelya boevoy trudovoy slavy mineralogii'
).split(' '))
const CORPORATE = /\b(OAO|OOO|ZAO)\b/

function isGeneric(name) {
  const own = slug(name).split('-').filter((w) => w && !GENERIC_WORDS.has(w) && !/^\d+$/.test(w))
  return own.join('').length < 4
}

function suggestion(t, cat, pop, sitelinks, name, match) {
  if (match) return 'exists'
  if (GARBAGE.test(name) || NOT_A_DESTINATION.test(name) || CORPORATE.test(name)) return 'skip'
  if (pop < 3 && isGeneric(name)) return 'maybe'
  if (cat === 'HIKING' && sitelinks < 10) return 'maybe'
  if (cat === 'LAKE' && t.water === 'reservoir' && sitelinks < 10) return 'maybe'
  if (pop >= 3) return 'keep'
  if (notable(t) && (t.waterway === 'waterfall' || ['hot_spring', 'cave_entrance', 'canyon'].includes(t.natural)
      || t.tourism === 'museum' || ['archaeological_site', 'caravanserai', 'castle', 'fort'].includes(t.historic))) return 'keep'
  if (pop === 2 || notable(t)) return 'maybe'
  return 'skip'
}

function englishName(t) {
  const wd = wikidata[t.wikidata]
  return wd?.labelEn ?? t['name:en'] ?? t.int_name ?? transliterate(t.name)
}

const existing = readCsv(poisCsv).map((r) => ({ id: r.external_id, name: r.name, lat: Number(r.lat), lon: Number(r.lon) }))

function existingMatch(p, name) {
  let best = null
  for (const e of existing) {
    const d = distanceKm(p, e)
    const similar = slug(e.name).includes(slug(name).split('-')[0]) || slug(name).includes(slug(e.name).split('-')[0])
    if ((d < 0.5 || (similar && d < 6)) && (!best || d < best.d)) best = { id: e.id, d }
  }
  return best
}

const pois = []
const lodgings = []
const seenWikidata = new Set()

for (const e of elements) {
  const t = e.tags
  const p = point(e)
  if (p.lat == null || !t.name) continue
  const osmId = `${e.type}/${e.id}`

  if (LODGING_TYPES.has(t.tourism)) {
    lodgings.push({
      osm_id: osmId, type: t.tourism, title: t['name:en'] ?? t.int_name ?? transliterate(t.name), name_local: t.name,
      lat: p.lat.toFixed(5), lon: p.lon.toFixed(5), region: nearestRegion(p), price_kgs: LODGING_PRICE[t.tourism],
      capacity: Number(t.beds ?? t.capacity) || 10, website: t.website ?? t['contact:website'] ?? '',
      suggest: CITIES.every((c) => distanceKm(p, c) > 15) && RURAL_TYPES.has(t.tourism) ? 'keep' : 'skip',
    })
    continue
  }

  if (t.wikidata) {
    if (seenWikidata.has(t.wikidata)) continue
    seenWikidata.add(t.wikidata)
  }
  if (t.historic === 'memorial' || t.historic === 'monument' || t.historic === 'tank') continue
  if (t.natural === 'glacier' && !t.wikidata) continue
  if (/hunting|corridor|коридор|охот|boloto|болото/i.test(`${t.name} ${t['name:en'] ?? ''}`)) continue

  const wd = wikidata[t.wikidata]
  const cat = category(t)
  const elevation = Number(t.ele) || wd?.elevation || null
  const [from, to] = season(elevation, cat)
  const [opens, closes, hoursSource] = hours(t, cat)
  const name = englishName(t).replace(/,/g, ' ')
  const match = existingMatch(p, name)
  const pop = popularity(wd?.sitelinks ?? 0, Boolean(wd))
  pois.push({
    review: '',
    suggest: suggestion(t, cat, pop, wd?.sitelinks ?? 0, name, match),
    external_id: slug(name) || slug(t.name),
    name,
    name_local: t.name,
    category: cat,
    tags: tagsFor(t, cat, elevation),
    region: nearestRegion(p),
    lat: p.lat.toFixed(5),
    lon: p.lon.toFixed(5),
    visit_duration_min: DURATION[cat],
    cost_kgs: cost(t, cat),
    opens_at: opens,
    closes_at: closes,
    season_from: from,
    season_to: to,
    popularity: pop,
    source: `osm:${osmId}${t.wikidata ? ` wd:${t.wikidata}` : ''}`,
    image_url: wd?.image ? `https://commons.wikimedia.org/wiki/Special:FilePath/${encodeURIComponent(wd.image)}?width=800` : '',
    description: (wd?.description ?? '').replace(/\s+/g, ' '),
    ele: elevation ?? '',
    hours_source: hoursSource,
    sitelinks: wd?.sitelinks ?? 0,
    existing_match: match ? `${match.id} (${match.d.toFixed(1)} km)` : '',
  })
}

const base = (id) => id.replace(/-\d+$/, '')
const kept = []
for (const p of pois) {
  if (p.suggest !== 'keep') continue
  const twin = kept.find((k) => base(k.external_id) === base(p.external_id) && distanceKm(k, p) < 3)
  if (twin) p.suggest = 'skip'
  else kept.push(p)
}

const anchors = [...existing, ...kept].map((p) => ({ lat: Number(p.lat), lon: Number(p.lon) }))
const chosenLodgings = []
for (const l of lodgings.filter((x) => x.suggest === 'keep').sort((a, b) => b.capacity - a.capacity)) {
  const near = anchors.some((a) => distanceKm(a, l) < 15)
  const crowded = chosenLodgings.some((c) => distanceKm(c, l) < 5)
  if (near && !crowded) chosenLodgings.push(l)
  else l.suggest = 'skip'
}

const ids = new Map()
for (const p of pois) {
  const n = ids.get(p.external_id) ?? 0
  ids.set(p.external_id, n + 1)
  if (n) p.external_id = `${p.external_id}-${n + 1}`
}

const order = { keep: 0, exists: 1, maybe: 2, skip: 3 }
pois.sort((a, b) => order[a.suggest] - order[b.suggest] || b.sitelinks - a.sitelinks || a.name.localeCompare(b.name))
lodgings.sort((a, b) => b.suggest.localeCompare(a.suggest) === 0 ? a.region.localeCompare(b.region) || a.title.localeCompare(b.title) : a.suggest === 'keep' ? -1 : 1)

fs.mkdirSync(candidatesDir, { recursive: true })
const previousReviews = (file, key) => {
  const full = path.join(candidatesDir, file)
  return new Map(fs.existsSync(full) ? readCsv(full).filter((r) => r.review).map((r) => [r[key], r.review]) : [])
}
const poiReviews = previousReviews('poi-candidates.csv', 'source')
const lodgingReviews = previousReviews('lodging-candidates.csv', 'osm_id')
for (const p of pois) p.review = poiReviews.get(p.source) ?? ''
for (const l of lodgings) l.review = lodgingReviews.get(l.osm_id) ?? ''

writeCsv(path.join(candidatesDir, 'poi-candidates.csv'), pois, [
  'review', 'suggest', 'external_id', 'name', 'name_local', 'category', 'tags', 'region', 'lat', 'lon',
  'visit_duration_min', 'cost_kgs', 'opens_at', 'closes_at', 'season_from', 'season_to', 'popularity', 'source',
  'image_url', 'description', 'ele', 'hours_source', 'sitelinks', 'existing_match',
])
writeCsv(path.join(candidatesDir, 'lodging-candidates.csv'), lodgings, [
  'review', 'suggest', 'osm_id', 'type', 'title', 'name_local', 'region', 'lat', 'lon', 'price_kgs', 'capacity', 'website',
])

const count = (k) => pois.filter((p) => p.suggest === k).length
const byCat = pois.filter((p) => p.suggest === 'keep').reduce((m, p) => ((m[p.category] = (m[p.category] ?? 0) + 1), m), {})
console.log(`OSM snapshot: ${fetchedAt}`)
console.log(`POI candidates: ${pois.length} (keep ${count('keep')}, maybe ${count('maybe')}, skip ${count('skip')}, already in dataset ${count('exists')})`)
console.log(`suggested keep by category: ${JSON.stringify(byCat)}`)
console.log(`lodging candidates: ${lodgings.length} (suggested keep ${lodgings.filter((l) => l.suggest === 'keep').length})`)
