// Exercise report renewal in a new rehearsal home. Only the QA reviewer
// can supply the second independent receipt. Never overwrite a decision.
import {mkdirSync,readFileSync,readdirSync,writeFileSync} from 'node:fs'
import {resolve,basename} from 'node:path'
import assert from 'node:assert/strict'
import {report} from '../tools/runs.ts'
import {guardOutput} from '../tools/production.ts'
import {createCatalog} from './catalog/index.ts'
import {createStore} from './records/store.ts'
import {sha} from './catalog/manifest.ts'

const [op,folder,run,seal,receipt,renewed]=process.argv.slice(2)
assert.match(run,/^evidence\/suite-[\w-]+$/)
const home=resolve(folder)
guardOutput(home)
const read=p=>JSON.parse(readFileSync(p,'utf8'))
const hash=p=>sha(readFileSync(p))
const save=(name,data)=>writeFileSync(resolve(home,name),JSON.stringify(data,null,2)+'\n',{flag:'wx'})
const approved=read(seal).approval
const fingerprint=()=>Object.fromEntries(['plan.json','index.json','run.tsv','report.json'].map(f=>[f,hash(resolve(run,f))]))
async function open(proof,extra={}){
  const c=await createCatalog({approved,runs:[run],qa:[proof],seal,archiveDir:resolve(home,'archive'),...extra})
  const db=createStore({mode:'演练',root:home,entries:c.entries,canShare:false,siteHash:c.siteHash,verify:c.verify})
  assert(!db.state().warning,db.state().warning)
  return db
}
if(op==='prepare'){
  mkdirSync(home)
  const db=await open(receipt),row=db.state().entries[0]
  assert.deepEqual(row.blockers,[])
  await db.decide({key:row.key,batch:row.batch,proof:row.proof,expectedSeq:0,requestId:'sample-accept',
    operator:'隔离流程演练',action:'签收',comment:'合成决定，不计入人工验收',viewport:'无人工试玩',confirmed:true})
  assert.equal(db.item(row.key).status,'已签收')
  const before=fingerprint()
  const initial=new Set(readdirSync(run))
  assert.equal(report(run).result,'通过')
  const audit=readdirSync(run).filter(d=>!initial.has(d))
  assert.equal(audit.length,1)
  const options={reissue:audit[0],reason:'复核相同原始证据与独立回执的重新关联'}
  const reportHash=hash(resolve(run,audit[0],'report.json'))
  assert.notEqual(reportHash,before['report.json'])
  assert.deepEqual(fingerprint(),before)
  const stale=(await open(receipt,options)).item(row.key)
  assert.equal(stale.status,'待验收')
  assert.equal(stale.independent.at(-1).result,'阻塞')
  assert(stale.blockers.length)
  save('request.json',{approved,run:basename(run),key:row.key,original:row.batch,stale:stale.batch,
    before,reportHash,options,receipt:hash(receipt)})
}else if(op==='verify'){
  const r=read(resolve(home,'request.json'))
  assert.deepEqual(fingerprint(),r.before)
  assert.equal(hash(receipt),r.receipt)
  assert.equal(r.run,basename(run))
  assert.equal(r.approved,approved)
  assert.equal(read(renewed).reportHash,r.reportHash)
  const db=await open(renewed,r.options)
  const current=db.item(r.key)
  assert.deepEqual(current.blockers,[])
  assert.equal(current.status,'待验收')
  assert.equal(current.reviews.length,0)
  assert.equal(new Set([r.original,r.stale,current.batch]).size,3)
  assert.equal((await db.checkedExport(r.key,r.original)).record.action,'签收')
  const old=await open(receipt)
  assert.equal(old.item(r.key).batch,r.original)
  assert.equal(old.item(r.key).status,'已签收')
  assert.equal((await open(renewed,r.options)).item(r.key).batch,current.batch)
  save('result.json',{...r,newBatch:current.batch,status:current.status,updated:hash(renewed)})
}else throw Error('expected prepare | verify')
