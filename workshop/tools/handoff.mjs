// Run from workshop after building. Only public files enter the author kit.
import assert from 'node:assert/strict'
import {buildSync} from 'esbuild'
import {chmodSync,cpSync,mkdirSync,mkdtempSync,readFileSync,readdirSync,writeFileSync,lstatSync,openSync,closeSync} from 'node:fs'
import {resolve,join} from 'node:path'
import {execFileSync,spawnSync} from 'node:child_process'
if(process.argv.length>2){
  await import('./kit-pack.mjs')
}else{
const root=resolve('../.cache')
mkdirSync(root,{recursive:true})
const run=mkdtempSync(join(root,'m1-handoff-')),base=join(run,'author'),kit=join(base,'public')
console.log(run)
for(const dir of [kit,join(base,'data/levels'),join(base,'data/models'),join(base,'selfcheck')]) mkdirSync(dir,{recursive:true})
function copy(from,to=from){
  cpSync(from,join(kit,to),{recursive:true,force:false,errorOnExist:true,filter:file=>{
    assert(!lstatSync(file).isSymbolicLink(),file)
    return true
  }})
}
for(const path of ['dist','dist-test','contracts/registry.json','contracts/README.md','contracts/examples',
  ...readdirSync('contracts').filter(x=>x.endsWith('.schema.json')).map(x=>'contracts/'+x)]) copy(path)
for(const tool of ['serve','hash','author-run']) copy('tools/'+tool+'.mjs',tool+'.mjs')
for(const file of ['assets.json','objects','choose.mjs','plan.json']) copy('../art-review/catalog/'+file,'catalog/'+file)
copy('tools/DELIVERY.md','DELIVERY.md')
for(const entry of ['contracts/author.ts','contracts/cli.ts','tools/compose.ts']){
  buildSync({entryPoints:[entry],bundle:true,platform:'node',format:'esm',target:'node24',outdir:kit,
    outExtension:{'.js':'.mjs'},banner:{js:"import {createRequire} from 'node:module';const require=createRequire(import.meta.url)"}})
}
function protect(dir){
  for(const file of readdirSync(dir)){
    const path=join(dir,file)
    if(lstatSync(path).isDirectory()) protect(path)
    else chmodSync(path,0o444)
  }
}
const manifest=join(run,'public.tsv')
const hash=check=>execFileSync(process.execPath,['tools/hash.mjs',kit,manifest],{
  encoding:'utf8',env:{...process.env,CHECK:check?'1':'0'}}).split(' ')[0]
const digest=hash(false)
protect(kit)
chmodSync(manifest,0o444)
assert.throws(()=>closeSync(openSync(join(kit,'author.mjs'),'r+')),{code:/^(EACCES|EPERM)$/})
function invoke(args,negative){
  const r=spawnSync(process.execPath,['public/author-run.mjs',...args],{cwd:base,encoding:'utf8'})
  if(negative){
    assert.equal(r.status,1,r.stderr)
    assert.match(r.stderr,negative)
  }else assert.equal(r.status,0,r.stderr)
  return r.stdout
}
const src='public/contracts/examples/level.json'
const books=JSON.parse(invoke(['author','list','object','书本']))
assert(books.some(b=>b.id==='book'))
invoke(['author','edit',src,'public/contracts/examples/edits.json','selfcheck/edit.json'])
invoke(['validate','Level','selfcheck/edit.json'])
invoke(['validate','Level','../public.tsv'],/ERR_ACCESS_DENIED|permission model|Access to this API/i)
invoke(['author','edit',src,'public/contracts/examples/edits.json','public/refused.json'],/ERR_ACCESS_DENIED|permission model|Access to this API/i)
invoke(['author','edit',src,'public/contracts/examples/edits.json','../refused.json'],/ERR_ACCESS_DENIED|permission model|Access to this API/i)
invoke(['author','edit',src,'public/contracts/examples/edits.json','selfcheck/edit.json'],/EEXIST/)
const selection=JSON.parse(invoke(['choose','public/catalog/plan.json']))
const probe='selfcheck/levels/gallery/1'
mkdirSync(join(base,probe),{recursive:true})
for(const name of ['level','layout','solution','acceptance']){
  cpSync('../production/levels/gallery/1/'+name+'.json',join(base,probe,name+'.json'))
}
invoke(['compose',probe])
invoke(['compose',probe,'--check'])
invoke(['preview','--check','gallery/1'])
assert(readFileSync(join(base,probe,'art.json')).equals(readFileSync('../production/levels/gallery/1/art.json')))
assert.equal(hash(true),digest)
const receipt={digest,created:new Date().toISOString(),catalogSelectionBytes:selection.bytes,
  readOnly:true,denied:['outside read','public write','outside write','duplicate edit'],
  positive:['list','edit','validate','choose','compose','check','preview both packages','byte comparison','protected manifest']}
writeFileSync(join(run,'receipt.json'),JSON.stringify(receipt,null,2)+'\n')
console.log(receipt)
}
