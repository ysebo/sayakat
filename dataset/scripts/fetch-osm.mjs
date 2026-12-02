import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { overpass } from './lib.mjs'

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..')
const out = path.join(root, 'raw', 'osm-raw.json')

const QUERY = `
[out:json][timeout:240];
area["ISO3166-1"="KG"][admin_level=2]->.kg;
(
  nwr["tourism"~"^(attraction|viewpoint|museum)$"]["name"](area.kg);
  nwr["historic"~"^(archaeological_site|castle|fort|monument|ruins|caravanserai|tomb|city_gate|memorial)$"]["name"](area.kg);
  nwr["natural"~"^(hot_spring|glacier|gorge|canyon|cave_entrance|arch|rock)$"]["name"](area.kg);
  nwr["waterway"="waterfall"]["name"](area.kg);
  nwr["natural"="water"]["water"~"^(lake|reservoir)$"]["name"]["wikidata"](area.kg);
  nwr["leisure"="nature_reserve"]["name"](area.kg);
  nwr["boundary"~"^(protected_area|national_park)$"]["name"](area.kg);
  nwr["amenity"="marketplace"]["name"](area.kg);
  nwr["amenity"="place_of_worship"]["name"]["wikidata"](area.kg);
  nwr["mountain_pass"="yes"]["name"]["wikidata"](area.kg);
  nwr["tourism"~"^(guest_house|hostel|camp_site|alpine_hut|hotel|chalet|wilderness_hut)$"]["name"](area.kg);
);
out center tags;
`

const data = await overpass(QUERY)
fs.mkdirSync(path.dirname(out), { recursive: true })
fs.writeFileSync(out, JSON.stringify({ fetchedAt: new Date().toISOString(), elements: data.elements }, null, 1))
console.log(`saved ${data.elements.length} OSM elements to ${path.relative(process.cwd(), out)}`)
