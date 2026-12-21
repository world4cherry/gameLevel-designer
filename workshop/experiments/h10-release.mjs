// 4.7 only. Run in the isolated workshop after both synthetic decisions.
// History is a loopback comparison, never a fallback for a missing signature.
import assert from 'node:assert/strict'
import {spawn} from 'node:child_process'
import {mkdirSync,existsSync,realpathSync,renameSync,writeFileSync} from 'node:fs'
import {basename,dirname,resolve} from 'node:path'
import {approvalRoot,checkLive,checkReceipt,digest,loadApproval} from '../tools/approval.ts'
import {verifyReview,recoverReview} from '../tools/handoff-approval.ts'
import {guardOutput} from '../tools/production.ts'
import {createCatalog} from '../workbench/catalog/index.ts'
import {file,json,manifest,sha,tree} from '../workbench/catalog/manifest.ts'
import {createStore,readRecorded} from '../workbench/records/store.ts'
import {roleResults,reportLinks} from '../workbench/shared/reports.ts'
import {shareHost} from '../workbench/share/host.ts'

assert.equal(process.argv.length,3,'h10-release.mjs <rehearsal root containing both decisions>')
const root=resolve(process.argv[2]),home=resolve(root,'review-home'),registry=resolve(root,'registry')
const out=resolve(root,'release'),at=name=>resolve(out,name)
guardOutput(out)
const hash=dir=>manifest(tree(dir)).hash
const read=path=>json(file(path))
const write=(path,data)=>{
  mkdirSync(dirname(path),{recursive:true})
  writeFileSync(path,data,{flag:'wx'})
}
const save=(name,data)=>write(at(name+'.json'),JSON.stringify(data,null,2)+'\n')
const matrix=log=>{
  const run=file(log).toString().replace(/^\uFEFF/,'').split(/\r?\n/)[0]
  assert.match(run,/^evidence\/suite-\d{13}-[\w-]+$/)
  return run
}
const protectedHashes=()=>({decisions:hash(resolve(home,'rehearsal')),archive:hash(resolve(home,'archive')),
  index:hash(resolve(registry,'h10-approved')),
  inbox:hash(resolve(registry,'h10-inbox')),identities:hash('evidence/approved/identities')})
const before=protectedHashes()
mkdirSync(out)
save('before',before)

// Reopen the catalog from the explicit running evidence. Only a private copy
// of the rehearsal registrations may have its selection cursor changed.
async function decision(v,action,previous){
  const path=name=>resolve(root,'gallery-'+v,name)
  const {id}=read(path('decision.json')),ref=read(path('review.json')),key='gallery@'+v
  const run=matrix(path('matrix.log')),seal=path('qa-public/seal.json'),receipt=path('qa-public/receipt.json')
  const a=loadApproval(id),{review,chain}=verifyReview(id)
  assert.deepEqual(chain,previous?[id,previous.id]:[id])
  assert.deepEqual(read(resolve(registry,'h10-approved','batch-'+review.decision.label,'record.json')),{id,...review})
  assert.deepEqual(a.members.map(m=>m.key),[key])
  assert.equal(a.defaultKey,key)
  const indexHash=sha(file(run+'/index.json')),reportHash=sha(file(run+'/report.json'))
  const qa=read(receipt),locked=read(path('locked.json'))
  assert.equal(locked.id,id)
  assert.equal(locked.seal,sha(file(seal)))
  assert(Date.parse(locked.at)<=Number(basename(run).split('-')[1]))
  checkReceipt(id,a,read(seal),qa,basename(run),indexHash)
  assert.equal(qa.reportHash,reportHash)
  const catalog=await createCatalog({archiveDir:at('verify'),approved:id,registry,runs:[run],qa:[receipt],seal})
  const copy=at('copy-'+v)
  for(const [name,b] of tree(resolve(home,'rehearsal')))write(resolve(copy,'rehearsal',name),b)
  const db=createStore({root:copy,mode:'演练',entries:catalog.entries,siteHash:catalog.siteHash,
    verify:catalog.verify,canShare:false})
  const row=db.item(key),record=readRecorded(home,'演练',ref.batch)
  assert.deepEqual(row.blockers,[])
  assert.equal(row.batch,ref.batch)
  assert.equal(record.action,action)
  assert.equal(record.proof,row.proof)
  assert.equal(record.siteHash,catalog.siteHash)
  assert.equal(record.previous,previous?.record.batch)
  assert.deepEqual(record.submission,JSON.parse(JSON.stringify(row.submission)))
  assert.deepEqual(record.roles,roleResults(row))
  assert.deepEqual(record.reports,reportLinks(row).map(link=>link.run))
  assert.deepEqual([ref.key,ref.approval,ref.run,ref.requestId,ref.action,ref.at],
    [key,id,run,record.requestId,action,record.time])
  assert.deepEqual([ref.simulation,ref.roles,ref.qaRun,ref.receipt,ref.previous],
    [true,record.roles,qa.qaRun,sha(file(receipt)),record.previous])
  assert.deepEqual((await db.checkedExport(key,row.batch)).record,record)
  await catalog.verify(key,true)
  const event={key,id,run,indexHash,reportHash,qaRun:qa.qaRun,receipt:sha(file(receipt)),seal:sha(file(seal)),
    batch:ref.batch,requestId:record.requestId,action,decisionHash:digest(record),siteHash:catalog.siteHash,
    player:a.playerHash,observe:a.observeHash,matrix:a.matrixHash,delivery:a.members[0].delivery,source:a.source}
  return {v,id,key,a,catalog,record,row,event,chain,seal:read(seal),qa}
}
function requireSignature({record,row}){
  if(record.action!=='签收'||record.confirmed!==true||row.status!=='已签收')throw Error('E_SIGNATURE')
}
const previous=await decision(202,'退回')
const current=await decision(204,'签收',previous)
assert.notEqual(current.catalog.siteHash,previous.catalog.siteHash)
assert.notEqual(current.event.qaRun,previous.event.qaRun)
requireSignature(current)
const failures=[]
function refuse(test,action,pattern){
  assert.throws(action,error=>{
    if(!pattern.test(String(error)))return false
    failures.push({test,message:String(error)})
    return true
  })
}
refuse('退回版申请发布',()=>requireSignature(previous),/E_SIGNATURE/)
refuse('旧版回执混入',()=>checkReceipt(current.id,current.a,current.seal,previous.qa,
  basename(current.event.run),current.event.indexHash),/E_RECEIPT 独立回执与本次运行不符/)

// The same allowlist and file verification used by the desk. The test never
// binds a LAN interface. Keep both origins alive across the offline rebuild.
const http=[]
function checkSite({catalog},site){
  const data=tree(site)
  for(const [path,b] of data){
    if(!catalog.files.has(path))throw Error('E_EXTRA '+path)
    if(catalog.files.get(path)!==sha(b))throw Error('E_BYTES '+path)
  }
  if(manifest(data).hash!==catalog.siteHash)throw Error('E_SITE')
  return manifest(data)
}
async function serve(item,site){
  const {catalog}=item
  const {server,origin}=await shareHost({...catalog,siteRoot:site},'127.0.0.1',0)
  return {server,origin,item,site}
}
async function probe({origin,item,site},other,phase){
  const {v,catalog}=item,entry='/play/'+catalog.siteHash+'/',dir='/levels/gallery/'+v+'/'
  checkSite(item,site)
  async function visit(path,expected){
    const res=await fetch(origin+path,{headers:{connection:'close'},redirect:'error',signal:AbortSignal.timeout(10000)})
    const body=Buffer.from(await res.arrayBuffer())
    http.push({phase,v,origin,path,status:res.status,bytes:body.length,hash:sha(body)})
    assert.equal(res.status,expected?200:404,path)
    if(expected)assert.equal(sha(body),expected,path)
    else assert.equal(body.toString(),'该试玩版本未开放或已下架',path)
  }
  for(const [name,h] of catalog.files)await visit(name==='index.html'?entry:'/'+name,h)
  await visit(entry+'?id=gallery&v='+v+'&nav=1',catalog.files.get('index.html'))
  for(const path of ['/desk/','/api/state','/api/export','/api/decision','/api/share','/approval.json',
    '/observe/index.html','/handoff.json','/task.json','/review.json','/qa-public/receipt.json','/report.json',
    dir+'solution.json',dir+'acceptance.json',dir+'layout.json',dir+'resources.json',
    '/levels/gallery/'+other.v+'/level.json',entry+'?id=gallery&v='+other.v,
    '/play/'+other.catalog.siteHash+'/?id=gallery&v='+other.v])await visit(path)
}

// Retain stdout, stderr and the exit status even for the first failed restore.
async function runNode(cwd,log,args){
  const env={...process.env,CATALOG:resolve(cwd,'../art-review/catalog'),TSX_DISABLE_CACHE:'1'}
  // Let the loopback hosts process requests and idle timeouts during rebuilds.
  const proc=spawn(process.execPath,args,{cwd,env,windowsHide:true,stdio:['ignore','pipe','pipe']})
  const result={stdout:'',stderr:''}
  proc.stdout.setEncoding('utf8').on('data',chunk=>{result.stdout+=chunk})
  proc.stderr.setEncoding('utf8').on('data',chunk=>{result.stderr+=chunk})
  proc.on('error',error=>{result.error=error})
  result.status=await new Promise(done=>proc.once('close',done))
  write(at(log+'.log'),result.stdout??'')
  save(log+'-exit',{args,status:result.status,stderr:result.stderr,error:result.error?.message})
  assert.equal(result.status,0,log+' '+(result.stderr??result.error))
  return result.stdout.trim()
}
function initialStates(work,run){
  const report=read(resolve(work,run,'report.json'))
  assert.equal(report.result,'通过')
  return report.cases.map(c=>{
    assert.match(c.path,/^evidence\/replay-[\w-]+\/case-\d+\.json$/)
    const state=read(resolve(work,c.path.replace(/\.json$/,'.frames.json')))
    assert.equal(state.frames[0].tick,0)
    return {group:c.group,mode:c.mode,caseId:c.caseId,seed:c.seed,result:c.result,
      initial:digest(state.frames[0].objects)}
  })
}

function checkPlayers(work,source,a){
  // Both approvals may have exactly the same player digest as the candidate.
  // A compatible live preview cannot supply missing files in a recovered tree.
  if(realpathSync(source)!==work)throw Error('E_PLAYER_SOURCE')
  assert.equal(hash(resolve(source,'dist')),a.playerHash)
  assert.equal(hash(resolve(source,'dist-test')),a.observeHash)
}
async function rebuild(item){
  const {id,v,a,key,event,chain}=item,folder='r'+v,dir=at(folder),work=resolve(dir,'workshop')
  const restored=recoverReview(id,dir)
  assert.deepEqual(restored.chain,chain)
  assert.equal(restored.archiveHash,id)
  checkSite(item,resolve(dir,'site'))
  if(v===202)refuse('误取当前播放器',()=>checkPlayers(work,process.cwd(),a),/E_PLAYER_SOURCE/)
  checkPlayers(work,work,a)
  const contents={}
  for(const path of ['production','art-review','observe','site']){
    const list=manifest(tree(resolve(dir,path)))
    assert.equal(list.hash,hash(resolve(approvalRoot(id),path)))
    write(at(folder+'-'+path+'.tsv'),list.tsv)
    contents[path]=list.hash
  }
  assert.equal(sha(file(resolve(work,'package-lock.json'))),a.source.lock)
  const npm=resolve(dirname(process.execPath),'node_modules/npm/bin/npm-cli.js')
  const cache=await runNode(work,folder+'-cache',[npm,'config','get','cache'])
  await runNode(work,folder+'-install',[npm,'ci','--offline','--ignore-scripts','--no-audit','--no-fund','--include=dev'])
  const cli=['--import','tsx']
  await runNode(work,folder+'-verify',[...cli,'tools/handoff-approval.ts','verify',id])
  await runNode(work,folder+'-matrix',[...cli,'tools/workshop.ts','test','--all','--approved',id])
  const run=matrix(at(folder+'-matrix.log'))
  assert.notEqual(run,event.run)
  const original=process.cwd(),cases=initialStates(original,event.run)
  assert.equal(cases.length,a.matrix.length)
  try{
    process.chdir(work)
    checkLive(a)
    for(const hash of [...chain,verifyReview(id).review.decision.base]){
      for(const m of loadApproval(hash).members)
        assert.equal(file('evidence/approved/identities/'+m.key+'.sha256').toString(),m.delivery)
    }
    const c=await createCatalog({approved:id,archiveDir:at('verify-restored'),runs:[run],qa:[]})
    await c.verify(key,true)
    assert.equal(c.siteHash,event.siteHash)
    const audit=c.entries[0].author.at(-1)
    assert.equal(audit.result,'通过',audit.summary)
    assert.equal(audit.actual,a.matrix.length)
    assert.deepEqual(initialStates(work,run),cases)
    if(v===204){
      recoverReview(previous.id,at('rollback'),true)
      checkSite(previous,at('rollback'))
    }
    return {id,key,folder,run,cache,lock:a.source.lock,contents,cases,indexHash:sha(file(run+'/index.json')),
      reportHash:sha(file(run+'/report.json')),chain,archiveHash:restored.archiveHash}
  }finally{process.chdir(original)}
}

function damagedCopy(){
  const cwd=process.cwd(),dir=at('incomplete'),id=previous.id
  const archive=tree(approvalRoot(id))
  const missing=[...archive.keys()].find(p=>p.startsWith('production/models/')&&p.endsWith('.glb'))
  assert(missing)
  for(const [name,b] of archive)if(name!==missing)write(resolve(dir,'evidence/approved',id,name),b)
  try{
    process.chdir(dir)
    refuse('旧模型缺失 '+missing,()=>recoverReview(id,at('invalid')),/E_HASH \/approved/)
    assert(!existsSync(at('invalid')))
  }finally{process.chdir(cwd)}
}

const history=at('history'),pending=at('pending'),site=at('site')
recoverReview(previous.id,history,true)
write(at('history.tsv'),checkSite(previous,history).tsv)
const oldHost=await serve(previous,history)
let newHost
try{
  await probe(oldHost,current,'history')
  recoverReview(current.id,pending,true)
  write(at('site.tsv'),checkSite(current,pending).tsv)
  const test=await serve(current,pending)
  try{await probe(test,previous,'pending')}finally{test.server.close()}
  await current.catalog.verify(current.key,true)
  assert.deepEqual(protectedHashes(),before)
  requireSignature(current)
  checkSite(current,pending)
  renameSync(pending,site)
  newHost=await serve(current,site)
  await probe(newHost,previous,'published')
  const bad=at('rejected')
  for(const [name,b] of tree(site))write(resolve(bad,name),b)
  const index=resolve(bad,'index.html'),bytes=file(index)
  writeFileSync(index,Buffer.concat([bytes.subarray(0,1).map(x=>x^1),bytes.subarray(1)]))
  refuse('入口改一字节',()=>checkSite(current,bad),/E_BYTES index.html/)
  writeFileSync(index,file(resolve(approvalRoot(current.id),'observe/index.html')))
  refuse('错用观测播放器',()=>checkSite(current,bad),/E_BYTES index.html/)
  writeFileSync(index,bytes)
  write(resolve(bad,'task.json'),'{}')
  refuse('混入管理材料',()=>checkSite(current,bad),/E_EXTRA task.json/)
  refuse('旧站覆盖',()=>recoverReview(previous.id,site,true),/E_REVIEW \/output-exists/)
  damagedCopy()
  const restored=[await rebuild(previous),await rebuild(current)]
  await probe(oldHost,current,'recovered')
  await probe(newHost,previous,'recovered')
  for(const item of [previous,current]){
    await item.catalog.verify(item.key,true)
    assert.deepEqual(readRecorded(home,'演练',item.record.batch),item.record)
  }
  const after=protectedHashes()
  assert.deepEqual(after,before)
  const result={mode:'隔离工程演练，合成决定',published:current.event,history:previous.event,
    rollback:{siteHash:hash(at('rollback')),published:false},restored,failures,before,after,
    requests:http.length,environment:{node:process.version,platform:process.platform,arch:process.arch}}
  save('result',result)
  console.log(JSON.stringify(result))
}finally{
  oldHost.server.close()
  newHost?.server.close()
  save('http',http)
  save('refusals',failures)
}
