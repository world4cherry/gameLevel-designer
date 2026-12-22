import assert from 'node:assert/strict'
import {lstatSync,mkdirSync,readFileSync,realpathSync,writeFileSync} from 'node:fs'
import {dirname,resolve} from 'node:path'
import {tsImport} from 'tsx/esm/api'

// A change to the internal catalogue or a new file in author/ does not grant
// permission to distribute it. Only these named files enter the author kit.
const documents=['ASSETS','CAPABILITIES','EXPORT','INTERACTION','LAYOUT','LEVEL-DESIGN',
  'LEVEL-FORMAT','LIMITATIONS','QUICKSTART','TESTING','TROUBLESHOOTING','VISUAL-QUALITY']
const notices=['ajv','esbuild','fast-deep-equal','fast-uri','json-schema-traverse',
  'rapier3d-compat','require-from-string','three','vite']
const templates=['AGENTS.md','tests/author.test.mjs']
const files=['.gitattributes','.gitignore','package.json','package-lock.json','README.md',...templates,
  ...documents.map(n=>'docs/'+n+'.md'),'licenses/ASSETS.md','licenses/LIBRARIES.md',
  ...notices.map(n=>'licenses/'+n+'.txt'),
  ...['files','level','pack','play','site'].map(n=>'tools/'+n+'.mjs')]
export const authorFiles=Object.freeze(Object.fromEntries(files.map(name=>
  [name,'author/'+name+(templates.includes(name)?'.template':'')])))

const {auditCatalog,digest}=await tsImport('./intake-assets.ts',import.meta.url)
const proofs=['assets.json','approved.json','../candidates.json',
  ...['food','furniture','marble','train'].map(n=>'../'+n+'-kit-license.txt'),
  '../polyhaven/source.json','../quaternius/source.json','../quaternius/files.json','../quaternius/License.txt']

function file(path){
  const stat=lstatSync(path)
  assert(stat.isFile()&&stat.nlink===1&&realpathSync.native(path)===path,'E_PATH '+path)
  return readFileSync(path)
}

// Build only the public subset. No catalogue plan, selected examples or
// source archives. Audit the staged bytes using the same rules as intake.
export function buildCatalog(out){
  const source=resolve('../art-review/catalog'),dest=resolve(out,'catalog')
  const index=file(resolve('tools/intake-pins.json'))
  const pins=JSON.parse(index)
  assert.deepEqual(new Set(Object.keys(pins)),new Set(proofs),'E_PROOF unexpected catalogue evidence')
  function put(name,bytes){
    const path=resolve(dest,name)
    mkdirSync(dirname(path),{recursive:true})
    assert.equal(realpathSync.native(dirname(path)),dirname(path),'E_PATH '+path)
    writeFileSync(path,bytes,{flag:'wx'})
  }
  put('pins.json',index)
  put('choose.mjs',file(resolve(source,'choose.mjs')))
  for(const name of proofs){
    const bytes=file(resolve(source,name))
    assert.equal(digest(bytes),pins[name],'E_PROOF '+name)
    put(name,bytes)
  }
  const {assets}=JSON.parse(file(resolve(dest,'assets.json')))
  assert.equal(new Set(assets.map(row=>row.id)).size,assets.length,'E_ASSET duplicate ID')
  for(const {sha256} of assets){
    assert.match(sha256,/^[a-f0-9]{64}$/)
    const name='objects/'+sha256+'.glb'
    put(name,file(resolve(source,name)))
  }
  const audit=auditCatalog(dest)
  assert.deepEqual(audit,{assets:739,models:739,bytes:27802192},'E_CATALOG approved release scope')
  return audit
}
