// Issuer only. Match the full H10 transfer against public inputs from the
// reviewed checkout. A new manifest alone cannot authorize extra materials.
// Separate review covers the meaning of the brief, guides, assets and tools.
import {buildSync} from 'esbuild'
import {lstatSync,readdirSync,realpathSync} from 'node:fs'
import {posix,relative,resolve,sep} from 'node:path'
import {file,json,manifest,sha} from '../workbench/catalog/manifest'
import {keyParts,readActiveTask,taskHash,verifyParent,type HandoffTask} from './handoff.ts'
import {auditCatalog} from './intake-assets'
import pins from './intake-pins.json'
import {deliveryUsage} from './production'

export const schemas=['Acceptance','Capability','Level','Report','Solution'].map(n=>n+'.schema.json')
const guides={'AUTHOR.md':'contracts/AUTHOR.md','DELIVERY.md':'tools/TASK-DELIVERY.md',
  'LAYOUT.md':'tools/LAYOUT.md','INPUT.md':'tools/INPUT.md'}
// Manifests of the two unpacked Node runtime dependencies installed with npm ci.
// Update only after reviewing the dependency change and its installed files.
export const dependencies={
  'playwright':'037e856836e7b45c47e642169b8069700f1ca759c1d28af100efa78bab9110e0',
  'playwright-core':'da10ee8e584276bc2fe3519806da175aeceac89c284a71e7873043ded931c616'
}
export function compileTools(root:string){
  const result=buildSync({entryPoints:['contracts/author.ts','contracts/cli.ts','tools/compose.ts','tools/kit.ts','tools/replay.ts'],
    outbase:'.',outdir:root,bundle:true,write:false,platform:'node',format:'esm',target:'node24',external:['playwright'],
    outExtension:{'.js':'.mjs'},banner:{js:"import {createRequire} from 'node:module';const require=createRequire(import.meta.url)"}})
  return result.outputFiles.map(f=>[relative(root,f.path).split(sep).join('/'),Buffer.from(f.contents)] as const)
}
function check(ok:unknown,name:string):asserts ok{
  if(!ok)throw Error('E_MATERIAL /'+name)
}

// Include directories in the boundary check. Even an empty, unlisted
// directory exposes a name to the author. Never traverse links.
function inventory(root:string){
  const files=new Map<string,Buffer>()
  function visit(prefix:string){
    const path=resolve(root,prefix)
    check(lstatSync(path).isDirectory()&&realpathSync(path)===path,prefix)
    const children=readdirSync(path,{withFileTypes:true})
    check(children.length,prefix)
    for(const child of children){
      const name=prefix+child.name
      if(child.isDirectory())visit(name+'/')
      else{
        const p=resolve(root,name)
        check(child.isFile()&&lstatSync(p).nlink===1,name)
        files.set(name,file(p))
      }
    }
  }
  visit('')
  return files
}

export function verifyAuthorMaterials(kit:string,task:HandoffTask,digest:string,
  listing:'public.tsv'|'public.tsv.pending'='public.tsv'){
  readActiveTask(task)
  const files=inventory(kit),list=files.get(listing)
  check(list&&sha(list)===digest,listing)
  files.delete(listing)
  const count=files.size
  check(manifest(files).hash===digest,'inventory')
  const installation=[...files.values()].reduce((n,b)=>n+b.length,list.length)
  deliveryUsage([],installation,task.budget)
  function take(name:string,bytes:Buffer|string){
    check(files.get(name)?.equals(Buffer.from(bytes)),name)
    files.delete(name)
  }
  function record(name:string,value:unknown){
    take(name,JSON.stringify(value,null,2)+'\n')
  }
  function group(prefix:string,hash:string,player=false){
    const rows=new Map<string,Buffer>()
    for(const [name,b] of files){
      if(!name.startsWith(prefix+'/'))continue
      const child=name.slice(prefix.length+1)
      if(player)check(/^(index\.html|assets\/[\w-]+\.(js|css))$/.test(child),name)
      rows.set(child,b)
      files.delete(name)
    }
    check(rows.size,prefix)
    const result=manifest(rows)
    check(result.hash===hash,prefix)
    if(player)take(prefix+'.tsv',result.tsv)
  }
  const saved=readActiveTask(json(files.get('task.json')??Buffer.from('null')))
  check(taskHash(saved)===taskHash(task),'task.json')
  const {players,origin}=saved.base
  record('task.json',saved)
  record('public/origin.json',{commit:origin.commit,dirty:origin.dirty})
  record('package.json',{name:'workshop-operator',version:json(file('package.json')).version,type:'module',private:true})
  for(const [name,src] of Object.entries(guides))take(name,file(src))
  for(const name of ['author-run.mjs','kit-launch.mjs','kit-boundary.mjs'])take(name,file('tools/'+name))
  for(const name of ['tools/hash.mjs','tools/serve.mjs','contracts/registry.json',...schemas.map(n=>'contracts/'+n)])
    take(name,file(name))
  group('dist',players.release,true)
  group('dist-test',players.observe,true)
  for(const [name,hash] of Object.entries(dependencies))group('node_modules/'+name,hash)
  for(const [name,bytes] of compileTools(kit))take(name,bytes)
  const catalog=resolve(kit,'catalog')
  take('catalog/choose.mjs',file('../art-review/catalog/choose.mjs'))
  take('catalog/pins.json',file('tools/intake-pins.json'))
  for(const [name,hash] of Object.entries(pins)){
    const path=posix.join('catalog',name),b=files.get(path)
    check(b&&sha(b)===hash,path)
    files.delete(path)
  }
  const audit=auditCatalog(catalog)
  const models=new Set<string>(json(file(resolve(catalog,'assets.json'))).assets.map((r:{sha256:string})=>r.sha256))
  for(const hash of models)check(files.delete('catalog/objects/'+hash+'.glb'),'catalog/objects')
  record('kit.json',{schemaVersion:2,role:'author',scope:'H10',taskHash:taskHash(task),
    origin:{commit:origin.commit,dirty:origin.dirty},players:{release:players.release,observe:players.observe},budget:saved.budget,audit})
  let parentFiles=0
  if(task.parent){
    const {id,revision}=keyParts(task.parent.key)
    const base='parent/levels/'+id+'/'+revision
    const parent=verifyParent(task,resolve(kit,base),catalog)!
    for(const [name,b] of parent.data)take(base+'/'+name,b)
    for(const [name,b] of parent.models)take('parent/models/'+name,b)
    parentFiles=parent.data.size+parent.models.size
  }
  check(!files.size,String(files.keys().next().value))
  return {files:count,installation,models:models.size,parentFiles,guides:Object.keys(guides),digest}
}
