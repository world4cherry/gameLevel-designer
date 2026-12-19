import {build} from 'vite'
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs'
import {resolve} from 'node:path'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'
import {tsImport} from 'tsx/esm/api'

// Same source as the web player. Bundle only public runtime resources for file:// use.
const choices=process.argv.slice(2)
let source='../production'
if(choices[0]==='--root'){
  choices.shift()
  source=choices.shift()
}
assert(source,'missing source directory')
assert(choices.length,'portable.mjs <id>@<revision> ...')
const {validate}=await tsImport('../contracts/validate.ts',import.meta.url)
const {validateArt}=await tsImport('../contracts/art.ts',import.meta.url)
const entries={}
for(const choice of choices){
  assert(/^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,95}@[1-9][0-9]*$/.test(choice))
  const [id,rev]=choice.split('@')
  const dir='/levels/'+id+'/'+rev+'/'
  const read=p=>readFileSync(resolve(source,'.'+p))
  const load=p=>entries[dir+p]=JSON.parse(read(dir+p).toString('utf8'))
  const level=load('level.json')
  validate('Level',level)
  assert.equal(level.id+'@'+level.revision,choice)
  if(!level.scene.art)continue
  const art=load('art.json')
  validateArt(art,level)
  for(const link of art.navigation) assert(choices.includes((link.id??id)+'@'+link.revision),'Include linked levels')
  for(const asset of art.assets){
    assert(/^[a-f0-9]{64}$/.test(asset.sha256)&&asset.license==='CC0-1.0')
    const path='/models/'+asset.sha256+'.glb'
    const bytes=read(path)
    assert.equal(bytes.length,asset.bytes,'Model length mismatch '+asset.id)
    assert.equal(createHash('sha256').update(bytes).digest('hex'),asset.sha256)
    entries[path]=bytes.toString('base64')
  }
}
const {output}=await build({logLevel:'error',build:{write:false,cssCodeSplit:false,modulePreload:false,
  rollupOptions:{output:{inlineDynamicImports:true}}}})
const scripts=output.filter(f=>f.type==='chunk'),styles=output.filter(f=>f.fileName.endsWith('.css'))
assert(scripts.length===1&&styles.length===1&&output.length===3)
const script=scripts[0].code.replace(/<\/script/gi,'<\\/script')
const json=JSON.stringify(entries).replaceAll('<','\\u003c')
const html=readFileSync('index.html','utf8').replace(/<link rel="stylesheet".*?>/,()=>'<style>'+styles[0].source+'</style>')
 .replace(/<script type="module".*?<\/script>/,()=>'<script type="application/json" id="local-levels" data-first="'+choices[0]+'">'+json+'</script><script type="module">'+script+'</script>')
assert(!html.includes('window.observe')&&!/\/(solution|acceptance)\.json/.test(html))
mkdirSync('dist-portable',{recursive:true})
const file=resolve('dist-portable','index.html')
writeFileSync(file,html)
console.log(file,Buffer.byteLength(html),createHash('sha256').update(html).digest('hex'))
