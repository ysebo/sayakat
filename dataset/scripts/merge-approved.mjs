import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { readCsv, slug } from './lib.mjs'

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..')
const dataDir = path.join(root, '..', 'api', 'src', 'main', 'resources', 'data')
const acceptSuggested = process.argv.includes('--accept-suggested')

const POI_HEADER = 'external_id,name,category,tags,region,lat,lon,visit_duration_min,cost_kgs,opens_at,closes_at,season_from,season_to,popularity,source,image_url,description'
const LODGING_HEADER = 'external_id,title,lat,lon,price_kgs,capacity,description'
const YES = new Set(['keep', 'yes', 'y', '+', 'ok'])

function decision(row) {
  const raw = (row.review ?? '').trim()
  const [verb, ...rest] = raw.split(':')
  const arg = rest.join(':').trim()
  if (YES.has(verb.toLowerCase())) return { action: 'add', name: arg || null }
  if (verb.toLowerCase() === 'fix' && arg) return { action: 'fix', target: arg }
  if (!raw && acceptSuggested && row.suggest === 'keep') return { action: 'add', name: null }
  return { action: 'none' }
}

const plain = (v) => String(v ?? '').replace(/[,\r\n]+/g, ' ').trim()

function load(file, header) {
  const lines = fs.readFileSync(file, 'utf8').replace(/\r/g, '').trimEnd().split('\n')
  if (lines[0] !== header) throw new Error(`${path.basename(file)}: unexpected header\n${lines[0]}`)
  return lines
}

const poiFile = path.join(dataDir, 'pois.csv')
const poiLines = load(poiFile, POI_HEADER)
const poiIds = new Set(poiLines.slice(1).map((l) => l.split(',')[0]))
let added = 0
let fixed = 0

for (const row of readCsv(path.join(root, 'candidates', 'poi-candidates.csv'))) {
  const d = decision(row)
  if (d.action === 'fix') {
    const i = poiLines.findIndex((l) => l.split(',')[0] === d.target)
    if (i < 1) throw new Error(`fix target not found in pois.csv: ${d.target}`)
    const cells = poiLines[i].split(',')
    cells[5] = row.lat
    cells[6] = row.lon
    if (!cells[15] && row.image_url) cells[15] = plain(row.image_url)
    if (cells[14] === 'manual') cells[14] = `manual ${plain(row.source)}`
    poiLines[i] = cells.join(',')
    fixed++
  }
  if (d.action !== 'add' || (row.existing_match && !d.name)) continue
  const name = d.name ?? row.name
  const id = d.name ? slug(d.name) : row.external_id
  if (poiIds.has(id)) continue
  poiIds.add(id)
  poiLines.push([
    plain(id), plain(name), plain(row.category), plain(row.tags), plain(row.region), row.lat, row.lon,
    row.visit_duration_min, row.cost_kgs, row.opens_at, row.closes_at, row.season_from, row.season_to,
    row.popularity, plain(row.source), plain(row.image_url),
    String(row.description ?? '').replace(/[\r\n]+/g, ' ').trim(),
  ].join(','))
  added++
}
fs.writeFileSync(poiFile, `${poiLines.join('\n')}\n`)

const lodgingFile = path.join(dataDir, 'lodgings.csv')
const lodgingLines = load(lodgingFile, LODGING_HEADER)
const lodgingIds = new Set(lodgingLines.slice(1).map((l) => l.split(',')[0]))
let addedLodgings = 0
const lodgingCandidates = path.join(root, 'candidates', 'lodging-candidates.csv')
for (const row of fs.existsSync(lodgingCandidates) ? readCsv(lodgingCandidates) : []) {
  if (decision(row).action !== 'add') continue
  const id = `osm-${row.osm_id.replace('/', '-')}`
  if (lodgingIds.has(id)) continue
  lodgingIds.add(id)
  lodgingLines.push([
    id, plain(row.title), row.lat, row.lon, row.price_kgs, row.capacity,
    `${row.type.replace('_', ' ')} from OpenStreetMap; price is an estimate`,
  ].join(','))
  addedLodgings++
}
fs.writeFileSync(lodgingFile, `${lodgingLines.join('\n')}\n`)

console.log(`POIs: added ${added}, coordinates fixed ${fixed}; lodgings: added ${addedLodgings}`)
console.log(`dataset now has ${poiLines.length - 1} POIs and ${lodgingLines.length - 1} lodgings`)
