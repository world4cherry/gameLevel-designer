// Discovery only. Deliberately separate from approved asset selection and composition.
import {readFileSync} from 'node:fs'
import {pathToFileURL} from 'node:url'
import {parseArgs} from 'node:util'
import assert from 'node:assert/strict'

const tiers = ['priority', 'material', 'per-item', 'discovery', 'excluded']
const registry = JSON.parse(readFileSync(new URL('./sources.json', import.meta.url), 'utf8'))
const validGallery = v => Number.isInteger(v) && v >= 1 && v <= 6
const isPage = value => {
  const url = new URL(value)
  return url.protocol === 'https:' && !url.username && !url.password
}

export function validateSources(doc) {
  assert(doc.schemaVersion === 1 && doc.usage === 'research-only', 'E_VERSION')
  for (const row of [...doc.sources, ...doc.samples]) {
    assert(!('license' in row || 'asset' in row || 'download' in row), 'E_RESEARCH_ONLY')
  }
  const ids = new Map()
  for (const s of doc.sources) {
    assert(/^[a-z0-9-]+$/.test(s.id) && !ids.has(s.id), 'E_SOURCE_ID')
    assert(tiers.includes(s.tier) && s.gallery.every(validGallery), 'E_SCOPE')
    assert([s.name,s.types,s.licenseNote,s.reviewNote,...s.tags].every(x => typeof x === 'string' && x.trim()), 'E_METADATA')
    assert(isPage(s.homepage) && isPage(s.termsOrExample), 'E_URL')
    ids.set(s.id, s)
  }
  for (const m of doc.samples) {
    const source = ids.get(m.sourceId)
    assert(source && source.tier !== 'excluded' && source.gallery.includes(m.gallery), 'E_REF')
    assert(isPage(m.page) && /^[0-9a-f]{64}$/.test(m.sha256), 'E_SAMPLE')
    assert([m.bytes,m.tris,m.meshes].every(n => Number.isSafeInteger(n) && n > 0), 'E_METRICS')
  }
}
validateSources(registry)

export function searchSources({query = '', gallery, tier, audit = false} = {}) {
  if (gallery !== undefined) assert(validGallery(gallery), 'E_GALLERY: 1–6')
  if (tier !== undefined) assert(tiers.includes(tier) && (tier !== 'excluded' || audit), 'E_TIER: excluded requires --audit')
  const aliases = [['植物','绿植','盆栽'], ['温室','花房'], ['书桌','办公桌'], ['食物','食品']]
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean)
    .map(word => aliases.find(group => group.includes(word)) ?? [word])
  const results = []
  for (const s of registry.sources) {
    if ((!audit && s.tier === 'excluded') || (tier && tier !== s.tier)) continue
    if (gallery && s.gallery.length && !s.gallery.includes(gallery)) continue
    const samples = registry.samples.filter(m => m.sourceId === s.id && (!gallery || gallery === m.gallery))
    const text = [s.id,s.name,s.types,...s.tags,...samples.flatMap(m => [m.label,m.name])].join(' ').toLowerCase()
    if (!words.every(group => group.some(w => text.includes(w)))) continue
    results.push({...s, samples})
  }
  return {usage:registry.usage, reviewedOn:registry.reviewedOn, count:results.length, results}
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const {values} = parseArgs({options:{query:{type:'string'},gallery:{type:'string'},tier:{type:'string'},audit:{type:'boolean'}}})
  if (values.gallery !== undefined) values.gallery = Number(values.gallery)
  console.log(JSON.stringify(searchSources(values), null, 2))
}
