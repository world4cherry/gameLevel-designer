// Internal AU24. Run the shipped planner in a fresh extraction. No run/resume,
// browser, published fixtures, simulated verifier or cached installation check.
import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import {createHash} from 'node:crypto'
import {existsSync,lstatSync,mkdirSync,readFileSync,readdirSync,realpathSync,writeFileSync} from 'node:fs'
import {dirname,isAbsolute,join,relative,resolve,sep} from 'node:path'
import {fileURLToPath} from 'node:url'

assert.equal(process.argv.length,5,'node experiments/author-batch.mjs <fresh-kit> <new-evidence> <trusted-CONTENTS-digest>')
const kit=resolve(process.argv[2]),out=resolve(process.argv[3]),trusted=process.argv[4].toLowerCase()
const MiB=1024**2,sha=data=>createHash('sha256').update(data).digest('hex')
const hash=path=>sha(readFileSync(path))
const json=path=>JSON.parse(readFileSync(path,'utf8'))
const pretty=v=>JSON.stringify(v,null,2)+'\n'
const save=(path,v)=>writeFileSync(path,pretty(v),{flag:'wx'})
const inbox=join(out,'inbox'),live=join(inbox,'plan.json')
const report={scope:'AU24 batch plan only',kit,contents:trusted,node:process.version,platform:process.platform,
  script:hash(fileURLToPath(import.meta.url)),started:new Date().toISOString(),ok:false,commands:[],tests:[]}
function normal(path,directory){
  const f=lstatSync(path)
  assert(directory?f.isDirectory():f.isFile()&&f.nlink===1,path)
  assert.equal(realpathSync.native(path),path)
  return f.size
}
function snapshot(root,skip=[]){
  const rows=[]
  function walk(dir){
    normal(dir,true)
    for(const entry of readdirSync(dir,{withFileTypes:true})){
      if(dir===root&&skip.includes(entry.name))continue
      const p=join(dir,entry.name),name=relative(root,p).split(sep).join('/')
      if(entry.isDirectory())walk(p)
      else rows.push({name,bytes:normal(p,false),sha256:hash(p)})
    }
  }
  walk(root)
  return rows.sort((a,b)=>a.name<b.name?-1:1)
}
function installation(after=false){
  const skip=after?['projects','.author-check']:[]
  if(!after)for(const name of ['projects','.author-check','output','.git'])assert(!existsSync(join(kit,name)),name)
  const rows=snapshot(kit,skip)
  assert.equal(hash(join(kit,'CONTENTS.sha256')),trusted)
  const manifest=rows.filter(r=>r.name!=='CONTENTS.sha256').map(r=>r.sha256+'  '+r.name+'\n').join('')
  assert.equal(sha(manifest),trusted,'Installation differs from trusted CONTENTS')
  return {files:rows.length,bytes:rows.reduce((n,r)=>n+r.bytes,0),entries:readdirSync(kit).filter(n=>!skip.includes(n)).sort()}
}
function cli(label,args,reject=null){
  const argv=['tools/level.mjs',...args],start=Date.now()
  const row={label,argv,expected:reject?1:0,reject,record:label+'.json'}
  report.commands.push(row)
  const {status,stdout,stderr,signal,error}=spawnSync(process.execPath,argv,{
    cwd:kit,env:{...process.env,NODE_PATH:'',NODE_OPTIONS:'',WORKSHOP_BROWSER_PATH:join(out,'no-browser')},
    windowsHide:true,timeout:1800000,maxBuffer:8*MiB,encoding:'utf8'})
  Object.assign(row,{ms:Date.now()-start,status,signal,error:error?.message})
  save(join(out,row.record),{...row,stdout,stderr})
  console.log(label,status,row.ms+'ms',reject??'')
  if(error)throw error
  assert.equal(status,row.expected,stderr.slice(-800))
  assert.equal(signal,null)
  if(reject){
    assert.equal(stdout,'')
    assert.equal(stderr.trimEnd(),reject)
    return
  }
  if(args[0]==='doctor')assert.match(stderr,/^记录 \.author-check[\\/]selfcheck[\\/][\w-]+\s*$/u)
  else assert.equal(stderr,'')
  return JSON.parse(stdout)
}

// Existing D03–D11 lab input, including the same five world-point conversions
// as check-author-cli.py. The sender performs the real static rebuild once.
function basePacket(){
  const source=fileURLToPath(new URL('../../production/levels/lab/1/',import.meta.url))
  report.fixture={
    'level.json':'768bb452ac341121df91ea875657c80847bebcade5c14ed133d553ecff959e2c',
    'solution.json':'36f9c7359886455f8673fb3e7fdff9d30fe3f21884a79b0d8ab9564ff6c75103',
    'acceptance.json':'4c7bd11805b58e6e52db086d71ef8b5679c0de929e4505c7c4547fb50f2b1b54'}
  const created=cli('create',['create','lab','42']),dir=join(kit,'projects/lab/data/levels/lab/1')
  assert.equal(created.key,'lab@1')
  assert.equal(resolve(kit,created.path),dir)
  let count=0
  for(const [name,pin] of Object.entries(report.fixture)){
    const raw=readFileSync(join(source,name),'utf8').replaceAll('\r\n','\n')
    assert.equal(sha(raw),pin,name)
    const doc=JSON.parse(raw)
    for(const task of doc.cases??[doc])for(const step of task.steps??[]){
      if(!Object.hasOwn(step,'x'))continue
      step.world=[(step.x-195)*9.5/390,0.6,0]
      delete step.x
      delete step.y
      count++
    }
    normal(join(dir,name),false)
    writeFileSync(join(dir,name),pretty(doc))
  }
  assert.equal(count,5)
  const path=join(inbox,'lab-1.json')
  const summary=cli('transfer-create',['transfer','create','lab@1',path])
  const data=json(path),m=data.manifest
  assert.equal(m.key,'lab@1')
  assert.equal(m.seed,42)
  assert.deepEqual(m.kit,report.identity)
  assert.deepEqual(summary,{sha256:hash(path),...m})
  assert.deepEqual(m.tasks.map(t=>t.mode+'/'+t.caseId),
    ['mouse','touch'].flatMap(mode=>['idle','edge','held','solve'].map(id=>mode+'/'+id)))
  return data
}

// Only change the revision, its source paths and dependent hashes. Every one
// of these 257 packets is checked by the installed verifyTransfer via the CLI.
function packets(){
  const base=basePacket(),all=[]
  for(let revision=1;revision<=257;revision++){
    const file='lab-'+revision+'.json',path=join(inbox,file)
    const manifest=structuredClone(base.manifest),sources={}
    manifest.key='lab@'+revision
    manifest.revision=revision
    for(const entry of manifest.files){
      const doc=JSON.parse(base.sources[entry.name])
      doc.revision=revision
      const text=pretty(doc)
      entry.name=entry.name.replace('/lab/1/','/lab/'+revision+'/')
      sources[entry.name]=text
      entry.bytes=Buffer.byteLength(text)
      entry.sha256=sha(text)
      if(entry.name.endsWith('/solution.json'))for(const t of manifest.tasks){
        if(t.kind==='solution')t.sha256=sha(JSON.stringify(doc))
      }
    }
    const encoded=JSON.stringify({manifest,sources})+'\n'
    if(revision===1)assert.equal(readFileSync(path,'utf8'),encoded)
    else writeFileSync(path,encoded,{flag:'wx'})
    const sha256=sha(encoded),item={file,sha256}
    if(revision===257)assert.deepEqual(cli('transfer-257',['transfer','verify',path,sha256]),{sha256,...manifest})
    const seconds=manifest.tasks.reduce((s,t)=>s+Math.ceil((t.durationMs+t.observeMs)/1000),0)
    const bytes=report.installation.bytes+3*Buffer.byteLength(encoded)+(128+16*manifest.tasks.length+seconds)*MiB
    all.push({item,key:manifest.key,bytes})
  }
  assert.equal(new Set(all.map(p=>p.key.toLowerCase())).size,257)
  assert.equal(new Set(all.map(p=>p.item.sha256)).size,257)
  return all
}

function matrix(all){
  const items=all.map(p=>p.item),[one,two]=items
  const plan=(items,volumeBytes=4096*MiB)=>({schemaVersion:1,items,volumeBytes,reserveBytes:1024*MiB})
  const max=JSON.stringify(plan(items.slice(0,256))).padEnd(MiB,' ')
  assert.equal(Buffer.byteLength(max),MiB)
  const cases=[]
  function add(label,input,reject=null,recovers=[]){
    const text=typeof input==='string'?input:JSON.stringify(input)+'\n'
    const file=label+'-plan.json'
    writeFileSync(join(out,file),text,{flag:'wx'})
    cases.push({label,file,reject,recovers,items:JSON.parse(text).items.length,bytes:Buffer.byteLength(text),sha256:sha(text)})
  }
  const copy=readFileSync(join(inbox,one.file))
  writeFileSync(join(inbox,'alias.json'),copy,{flag:'wx'})
  writeFileSync(join(out,'outside.json'),copy,{flag:'wx'})
  add('minimum',plan([one]))
  add('empty',plan([]),'E_PLAN')
  add('restore-empty',plan([one]),null,['empty'])
  add('duplicate',plan([one,one]),'E_DUPLICATE lab@1')
  add('alias',plan([one,{...one,file:'alias.json'}]),'E_DUPLICATE lab@1')
  add('restore-unique',plan([one,two]),null,['duplicate','alias'])
  add('parent',plan([{...one,file:'../outside.json'}]),'E_PLAN_ITEM')
  add('restore-parent',plan([one]),null,['parent'])
  add('bad-pin',plan([one,{...two,sha256:one.sha256}]),'E_HASH item-2')
  add('restore-pin',plan([one,two]),null,['bad-pin'])
  add('short-volume',plan([one],all[0].bytes-1),'E_VOLUME item-1')
  add('exact-volume',plan([one],all[0].bytes),null,['short-volume'])
  // Both independent overflows resolve to the very same valid upper bound.
  add('too-many',plan(items),'E_PLAN')
  add('too-large',max+' ','E_SIZE')
  add('maximum',max,null,['too-many','too-large'])
  return cases
}
function expectedPlan(all,entry,plan){
  const {volumeBytes,reserveBytes}=plan
  let volumes=1,totalBytes=0,used=0
  const rows=plan.items.map((item,i)=>{
    const {key,bytes}=all[i]
    assert.deepEqual(item,all[i].item)
    if(used+bytes>volumeBytes){volumes++;used=0}
    totalBytes+=bytes
    used+=bytes
    return {index:i+1,key,sha256:item.sha256,bytes,volume:volumes}
  })
  return {schemaVersion:1,sha256:entry.sha256,kit:report.identity,reserveBytes,volumeBytes,totalBytes,volumes,rows}
}
function run(all,cases){
  const snap=()=>sha(JSON.stringify([readdirSync(kit).sort(),snapshot(join(kit,'projects')),
    snapshot(join(kit,'.author-check')),snapshot(inbox,['plan.json']),hash(join(out,'outside.json'))]))
  report.before=snap()
  for(const entry of cases){
    const test={...entry,ok:false}
    report.tests.push(test)
    const bytes=readFileSync(join(out,entry.file))
    assert.equal(sha(bytes),entry.sha256)
    writeFileSync(live,bytes,{flag:report.tests.length===1?'wx':'w'})
    try{
      const result=cli(entry.label,['batch','plan',live],entry.reject)
      if(!entry.reject){
        assert.deepEqual(result,expectedPlan(all,entry,JSON.parse(bytes)))
        test.volumes=result.volumes
        test.totalBytes=result.totalBytes
      }
      test.ok=true
    }catch(error){
      test.error=String(error.stack??error)
      console.error(entry.label,test.error.slice(0,700))
    }finally{
      test.planAfter=hash(live)
      test.after=snap()
      save(join(out,entry.label+'-check.json'),test)
      assert.equal(test.planAfter,entry.sha256)
      assert.equal(test.after,report.before)
    }
  }
}

assert.match(trusted,/^[0-9a-f]{64}$/)
for(const [a,b] of [[kit,out],[out,kit]]){
  const path=relative(a,b)
  assert(isAbsolute(path)||path==='..'||path.startsWith('..'+sep),'Separate kit and evidence roots required')
}
normal(dirname(out),true)
mkdirSync(out)
mkdirSync(inbox)
try{
  report.installation=installation()
  const doctor=cli('doctor',['doctor','--static'])
  assert.deepEqual(cli('list',['list']),[])
  report.identity={version:json(join(kit,'package.json')).version,digest:doctor.kitHash,contents:trusted,players:doctor.players}
  const all=packets(),cases=matrix(all)
  report.planned=cases.length
  save(join(out,'matrix.json'),{contents:trusted,script:report.script,identity:report.identity,all,cases})
  run(all,cases)
  assert.deepEqual(installation(true),report.installation)
  assert.deepEqual(cli('list-after',['list']),[{id:'lab',revisions:[1]}])
  assert(report.tests.every(t=>t.ok),'Unexpected planner result. Inspect individual records.')
  report.ok=true
}catch(error){
  report.error=String(error.stack??error)
  throw error
}finally{
  const tests=report.tests
  report.counts={executed:tests.length,passed:tests.filter(t=>t.ok).length,failed:tests.filter(t=>!t.ok).length,
    rejectedAsExpected:tests.filter(t=>t.ok&&t.reject).length,acceptedAsExpected:tests.filter(t=>t.ok&&!t.reject).length,
    notRun:report.planned===undefined?null:report.planned-tests.length}
  report.finished=new Date().toISOString()
  save(join(out,'summary.json'),report)
  console.log(join(out,'summary.json'),report.counts)
}
