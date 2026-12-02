import fs from 'node:fs'

export const USER_AGENT = 'sayakat-diploma-dataset/0.1 (+https://github.com/ysebo/sayakat)'

export const OVERPASS_MIRRORS = [
  'https://overpass.kumi.systems/api/interpreter',
  'https://overpass-api.de/api/interpreter',
  'https://overpass.private.coffee/api/interpreter',
  'https://maps.mail.ru/osm/tools/overpass/api/interpreter',
]

export async function overpass(query) {
  for (const url of OVERPASS_MIRRORS) {
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'User-Agent': USER_AGENT, 'Content-Type': 'application/x-www-form-urlencoded' },
        body: `data=${encodeURIComponent(query)}`,
        signal: AbortSignal.timeout(240_000),
      })
      const text = await res.text()
      if (!res.ok || !text.startsWith('{')) throw new Error(`${res.status} ${text.slice(0, 80)}`)
      console.log(`overpass: ${url}`)
      return JSON.parse(text)
    } catch (e) {
      console.warn(`overpass mirror failed: ${url} — ${e.message}`)
    }
  }
  throw new Error('All Overpass mirrors failed')
}

export async function wikidataEntities(ids) {
  const out = {}
  for (let i = 0; i < ids.length; i += 50) {
    const batch = ids.slice(i, i + 50)
    const url = `https://www.wikidata.org/w/api.php?action=wbgetentities&format=json&props=labels|descriptions|claims|sitelinks&languages=en|ru&ids=${batch.join('|')}`
    const res = await fetch(url, { headers: { 'User-Agent': USER_AGENT } })
    const json = await res.json()
    Object.assign(out, json.entities ?? {})
    await new Promise((r) => setTimeout(r, 300))
  }
  return out
}

const CYRILLIC = {
  а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', е: 'e', ё: 'yo', ж: 'zh', з: 'z', и: 'i', й: 'y', к: 'k', л: 'l',
  м: 'm', н: 'n', ң: 'ng', о: 'o', ө: 'o', п: 'p', р: 'r', с: 's', т: 't', у: 'u', ү: 'u', ф: 'f', х: 'kh',
  ц: 'ts', ч: 'ch', ш: 'sh', щ: 'shch', ъ: '', ы: 'y', ь: '', э: 'e', ю: 'yu', я: 'ya',
}

export function transliterate(text) {
  return [...text]
    .map((ch) => {
      const lower = ch.toLowerCase()
      const latin = CYRILLIC[lower]
      if (latin === undefined) return ch
      return ch === lower ? latin : latin.charAt(0).toUpperCase() + latin.slice(1)
    })
    .join('')
}

export function slug(text) {
  return transliterate(text)
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 60)
}

export function distanceKm(a, b) {
  const rad = (d) => (d * Math.PI) / 180
  const dLat = rad(b.lat - a.lat)
  const dLon = rad(b.lon - a.lon)
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLon / 2) ** 2
  return 2 * 6371 * Math.asin(Math.sqrt(h))
}

export function readCsv(file) {
  const text = fs.readFileSync(file, 'utf8').replace(/^﻿/, '')
  const rows = []
  let row = []
  let cell = ''
  let quoted = false
  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') {
        cell += '"'
        i++
      } else if (c === '"') quoted = false
      else cell += c
    } else if (c === '"') quoted = true
    else if (c === ',') {
      row.push(cell)
      cell = ''
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++
      row.push(cell)
      if (row.some((v) => v !== '')) rows.push(row)
      row = []
      cell = ''
    } else cell += c
  }
  if (cell !== '' || row.length) {
    row.push(cell)
    rows.push(row)
  }
  const [header, ...body] = rows
  return body.map((r) => Object.fromEntries(header.map((h, i) => [h, r[i] ?? ''])))
}

export function writeCsv(file, rows, columns) {
  const esc = (v) => {
    const s = v == null ? '' : String(v)
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
  }
  const lines = [columns.join(','), ...rows.map((r) => columns.map((c) => esc(r[c])).join(','))]
  fs.writeFileSync(file, `${lines.join('\n')}\n`)
}

export const REGION_CENTROIDS = [
  { region: 'Chuy', lat: 42.75, lon: 74.6 },
  { region: 'Issyk-Kul', lat: 42.25, lon: 77.8 },
  { region: 'Naryn', lat: 41.3, lon: 75.6 },
  { region: 'Talas', lat: 42.35, lon: 72.4 },
  { region: 'Jalal-Abad', lat: 41.5, lon: 72.6 },
  { region: 'Osh', lat: 40.1, lon: 73.2 },
  { region: 'Batken', lat: 39.95, lon: 70.9 },
]

export function nearestRegion(point) {
  return REGION_CENTROIDS.reduce((best, r) => (distanceKm(point, r) < distanceKm(point, best) ? r : best)).region
}
