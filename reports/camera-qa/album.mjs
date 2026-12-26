// Produce a local, read-only visual index next to a verified capture set.
// The HTML references lossless originals. No cropped PNGs replace evidence.
import {readFileSync,writeFileSync} from 'node:fs'
import {join,resolve,basename} from 'node:path'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'
import {checkRadius} from './scene-lens.mjs'
const [from,output]=process.argv.slice(2)
const dir=resolve(from)
const inDir=file=>join(dir,file)
const {cases,errors}=JSON.parse(readFileSync(inDir('results.json')))
assert.deepEqual(errors,[])
assert.equal(cases.length,192)
assert.equal(cases.filter(row=>row.group==='main').length,144)
assert.equal(new Set(cases.map(row=>row.key)).size,cases.length)
const manifest=cases.map(row=>{
  const {id,code,width,height,shot,raw,overlay,group}=row
  if(code!=='legacy')checkRadius(id,code,row.seen.camera.position)
  assert.equal(raw.path,row.key+'.png')
  assert.equal(overlay.path,row.key+'-overlay.png')
  for(const f of [raw,overlay]){
    assert(/^[\w-]+\.png$/.test(f.path)&&basename(f.path)===f.path)
    const data=readFileSync(inDir(f.path))
    assert.deepEqual([data.readUInt32BE(16),data.readUInt32BE(20)],[width,height])
    assert.equal(data.length,f.bytes)
    assert.equal(createHash('sha256').update(data).digest('hex'),f.sha256)
  }
  return {id,code,width,height,angle:shot.angle,group,raw:raw.path,overlay:overlay.path}
})
const target=output??'三关画面对照.html'
assert.equal(target,basename(target))
const html=readFileSync(new URL('album.html',import.meta.url),'utf8')
  .replace('/* manifest */[]',()=>JSON.stringify(manifest).replaceAll('<','\\u003c'))
writeFileSync(inDir(target),html,{flag:'wx'})
console.log(inDir(target),manifest.length,'verified pairs')
