// Explicit destination selects the offline R10 rehearsal. Never copy a source
// tree, a generated example, editable outputs or local browser profiles.
import {buildSync} from 'esbuild'
import {execFileSync} from 'node:child_process'
import {cpSync,lstatSync,mkdirSync,readFileSync,realpathSync,readdirSync,renameSync,writeFileSync} from 'node:fs'
import {dirname,resolve} from 'node:path'
import {tsImport} from 'tsx/esm/api'
import assert from 'node:assert/strict'
import {inside,regular} from './kit-boundary.mjs'

const [target,option,...extra]=process.argv.slice(2)
const isTask=option==='--task'
assert(target&&(isTask?(extra.length===2||extra.length===3):!extra.length),
  'kit-pack.mjs <new directory> [budget.json | --task <registry> <task.json> [parent-dir]]')
const root=resolve(target)
assert(realpathSync(dirname(root))===dirname(root),'E_PATH /destination parent')
const read=file=>JSON.parse(regular(resolve(file)).toString('utf8').replace(/^\uFEFF/,''))
const protocol=isTask?await tsImport('./handoff.ts',import.meta.url):null
const authority=isTask?await tsImport('./handoff-register.ts',import.meta.url):null
const [registry,taskFile,parentDir]=extra
const task=isTask?protocol.readTask(read(taskFile)):null
if(task){
  assert(task.purpose==='rehearsal','E_SCOPE H10 limited to rehearsal')
  assert(!inside(resolve(registry),root)&&!inside(root,resolve(registry)),'E_PATH /registry')
  authority.authorizeTask(registry,task)
  const {loadApproval,checkLive}=await tsImport('./approval.ts',import.meta.url)
  const approved=loadApproval(task.base.approval)
  checkLive(approved)
  const {commit,dirty}=approved.source
  assert.deepEqual(task.base.origin,{commit,dirty},'E_BINDING /task/base/origin')
  assert.deepEqual(task.base.players,{release:approved.playerHash,observe:approved.observeHash},'E_BINDING /task/base/players')
}
const budget=task?task.budget:option?read(option):{}
const {auditCatalog}=await tsImport('./intake-assets.ts',import.meta.url)
const {deliveryUsage,guardOutput}=await tsImport('./production.ts',import.meta.url)
guardOutput(root,parentDir)
deliveryUsage([],0,budget)
const catalog='../art-review/catalog'
const audit=auditCatalog(catalog)
const parent=task?protocol.verifyParent(task,parentDir,catalog):null
mkdirSync(root)
function copy(from,to=from){
  cpSync(from,resolve(root,to),{recursive:true,errorOnExist:true,force:false,filter:file=>{
    const entry=lstatSync(file)
    assert(entry.isDirectory()||entry.isFile()&&entry.nlink===1,'E_PATH '+file)
    assert(realpathSync(resolve(file))===resolve(file),'E_PATH '+file)
    return true
  }})
}
function save(name,value){
  writeFileSync(resolve(root,name),JSON.stringify(value,null,2)+'\n',{flag:'wx'})
}
for(const name of ['dist','dist-test','tools/hash.mjs','tools/serve.mjs','node_modules/playwright','node_modules/playwright-core'])copy(name)
for(const name of ['author-run.mjs','kit-launch.mjs','kit-boundary.mjs'])copy('tools/'+name,name)
copy('contracts/AUTHOR.md','AUTHOR.md')
// Do not ship developer commands or the legacy embedded-kit instructions.
if(task){
  copy('tools/TASK-DELIVERY.md','DELIVERY.md')
  for(const name of ['LAYOUT.md','INPUT.md'])copy('tools/'+name,name)
}
else{
  const guide=readFileSync('tools/DELIVERY.md','utf8')
  const section=(a,b)=>guide.slice(guide.indexOf(a),b?guide.indexOf(b):undefined)
  writeFileSync(resolve(root,'DELIVERY.md'),
    section('#','签发任务包另有')+'\n\n'+section('## 操作员','## 兼容旧版')+section('## 每次提交'),{flag:'wx'})
}
for(const name of ['registry.json',...readdirSync('contracts').filter(x=>x.endsWith('.schema.json'))])
  copy('contracts/'+name,'contracts/'+name)
const pins=JSON.parse(readFileSync('tools/intake-pins.json'))
for(const name of [...Object.keys(pins),'plan.json','choose.mjs'])
  copy(catalog+'/'+name,'catalog/'+name)
const assets=JSON.parse(readFileSync(catalog+'/assets.json')).assets
for(const hash of new Set(assets.map(row=>row.sha256)))
  copy(catalog+'/objects/'+hash+'.glb','catalog/objects/'+hash+'.glb')
copy('tools/intake-pins.json','catalog/pins.json')
if(task){
  save('task.json',task)
  if(parent){
    const dir=resolve(root,'parent/levels',parent.level.id,String(parent.level.revision))
    mkdirSync(dir,{recursive:true})
    for(const [name,data] of parent.data)writeFileSync(resolve(dir,name),data,{flag:'wx'})
    if(parent.models.size)mkdirSync(resolve(root,'parent/models'))
    for(const [name,data] of parent.models)writeFileSync(resolve(root,'parent/models',name),data,{flag:'wx'})
    protocol.verifyParent(task,dir,resolve(root,'catalog'))
  }
}else for(const [sub,files] of [['lab/1',[]],['gallery/1',['layout']]]){
  for(const name of ['level','solution','acceptance',...files])
    copy('../production/levels/'+sub+'/'+name+'.json','sources/'+sub+'/'+name+'.json')
}
mkdirSync(resolve(root,'public'))
const git=(...args)=>execFileSync('git',args,{encoding:'utf8'}).trim()
const origin={commit:git('rev-parse','HEAD'),dirty:!!git('status','--porcelain','--','.','../production','../art-review')||
  !git('ls-files','index.html')}
save('public/origin.json',origin)
save('package.json',{name:'workshop-operator',version:JSON.parse(readFileSync('package.json')).version,type:'module',private:true})
buildSync({entryPoints:['contracts/author.ts','contracts/cli.ts','tools/compose.ts','tools/kit.ts','tools/replay.ts'],
  outbase:'.',outdir:root,bundle:true,platform:'node',format:'esm',target:'node24',external:['playwright'],
  outExtension:{'.js':'.mjs'},banner:{js:"import {createRequire} from 'node:module';const require=createRequire(import.meta.url)"}})
function manifest(directory,out){
  return execFileSync(process.execPath,['tools/hash.mjs',directory,resolve(root,out)],
    {env:{...process.env,CHECK:'0'},encoding:'utf8'}).split(' ')[0]
}
const players={release:manifest(resolve(root,'dist'),'dist.tsv'),observe:manifest(resolve(root,'dist-test'),'dist-test.tsv')}
if(task){
  assert.deepEqual(origin,task.base.origin,'E_BINDING /origin')
  assert.deepEqual(players,task.base.players,'E_BINDING /players')
  save('kit.json',{schemaVersion:2,role:'author',scope:'H10',taskHash:protocol.taskHash(task),origin,players,budget,audit})
}else save('kit.json',{schemaVersion:1,scope:'E03',origin,players,budget,audit})
// public.tsv is deliberately external to the files it inventories.
// Publish the completion manifest only when the measured installation fits.
const pending='public.tsv.pending'
const digest=manifest(root,pending)
const list=readFileSync(resolve(root,pending))
const installation=list.length+list.toString().trimEnd().split('\n').reduce((n,row)=>n+Number(row.split('\t')[1]),0)
deliveryUsage([],installation,budget)
if(task)authority.bindKit(registry,task,digest)
renameSync(resolve(root,pending),resolve(root,'public.tsv'))
console.log(JSON.stringify({root,digest,origin,players,audit,installation,budget},null,2))
