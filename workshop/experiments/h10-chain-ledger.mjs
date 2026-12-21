// Reconstruct the flow from immutable records, never from a planned duration.
import assert from 'node:assert/strict'
import {readFileSync,readdirSync,existsSync,writeFileSync} from 'node:fs'
import {resolve} from 'node:path'
import {file,json,manifest,sha,tree} from '../workbench/catalog/manifest.ts'
import {readRecorded} from '../workbench/records/store.ts'
import {taskHash} from '../tools/handoff.ts'
import {verifyReview} from '../tools/handoff-approval.ts'
import {guardOutput} from '../tools/production.ts'
import {summarizeBatch} from '../tools/ledger.ts'

const root=resolve(process.argv[2]),registry=resolve(root,'registry')
guardOutput(root)
const tasks=[],fullAttempts=[],flow=[]
const read=p=>json(file(p)),hash=p=>sha(file(p))
const {base,beforeHash,created}=read(resolve(root,'baseline.json'))
assert.equal(beforeHash,hash(resolve(root,'../qa-before.json')))
const authority=resolve(registry,'h10-authority')
const eventsLog=readdirSync(authority).filter(n=>/^\d{10}$/.test(n)).sort().map(n=>read(resolve(authority,n,'event.json')))
const release=read(resolve(root,'release/result.json'))
let last
for(const revision of [201,202,203,204]){
  const dir=resolve(root,'gallery-'+revision),at=name=>resolve(dir,name)
  const t=read(at('task.json')),intake=read(at('intake.json'))
  const key='gallery@'+revision
  assert.equal(t.key,key)
  assert.equal(t.base.approval,base)
  const log=readFileSync(at('session.log'),'utf8').split(/\r?\n/).filter(Boolean)
  const start=JSON.parse(log[0]),end=JSON.parse(log.at(-1)),received=start.at
  assert.equal(start.digest,hash(at('kit/public.tsv')))
  assert.equal(end.status,0)
  assert(Date.parse(created)<=Date.parse(t.issuedAt)&&Date.parse(t.issuedAt)<=Date.parse(received))
  const retryOf=last?.refusal?'refusal-'+last.key:undefined
  if(retryOf)assert.deepEqual(t.retry,{key:last.key,taskHash:last.taskHash,refusal:last.refusal})
  else assert.equal(t.retry,null)
  const events=[{type:'intervention',attempt:'fixture-'+revision,action:'edit',rescue:true,actor:'隔离演练脚本',
    reason:'使用旧样例或已知改法',detail:'提供既有样例数据并按脚本修改标题',proof:hash(at('session.log')),at:received}]
  const files=tree(at('author')),proof=manifest(files).hash
  const item={key,task:t.task,version:t.version,taskHash:taskHash(t),proof,files:files.size,
    parent:t.parent?.key??null,issued:t.issuedAt,received,kit:start.digest}
  for(const name of readdirSync(at('author/selfcheck')).sort()){
    const command=at('author/selfcheck/'+name+'/command.json')
    if(!existsSync(command))continue
    const result=resolve(command,'../result.json'),r=read(result)
    assert.equal(r.exitCode,0)
    const type=({draft:'draft',recheck:'partial',check:'full'})[read(command).op]
    if(!type)continue
    if(type==='full')fullAttempts.push(name)
    events.push({type,attempt:name,at:r.finished,exit:r.exitCode,proof:hash(result)})
  }
  assert.equal(events.filter(e=>e.type==='full').length,1)
  assert.equal(events.filter(e=>e.type==='partial').length,revision>=203?1:0)
  if(revision%2){
    const refusal=read(at('refusal.json'))
    assert.deepEqual(intake,{refusal})
    assert.equal(refusal.sourceProof,proof)
    assert.equal(refusal.taskHash,item.taskHash)
    const diagnostic=resolve(registry,'h10-issues',refusal.issue,'issue.json')
    assert.equal(refusal.refusal,hash(diagnostic))
    const evidence=read(diagnostic)
    assert.equal(evidence.proof,manifest(tree(at('failed'))).hash)
    assert.equal(evidence.proof,refusal.failedProof)
    assert.equal(evidence.attempt,refusal.attempt)
    assert.equal(evidence.taskHash,item.taskHash)
    const matches=eventsLog.filter(e=>e.type==='reject'&&e.taskHash===item.taskHash)
    assert.equal(matches.length,1)
    assert.equal(matches[0].at,refusal.at)
    assert.equal(matches[0].refusal,refusal.refusal)
    events.push({type:'reject',attempt:'refusal-'+key,at:refusal.at,reason:'传输副本缺件 '+refusal.omitted,
      proof:refusal.refusal})
    assert(!existsSync(at('decision.json'))&&!existsSync(at('review.json')))
    Object.assign(item,{refusal:refusal.refusal,issue:refusal.issue,omitted:refusal.omitted})
  }else{
    const {first,again}=intake
    assert.deepEqual(first,again)
    assert.equal(first.proof,proof)
    const decision=read(at('decision.json')),record=read(at('review.json'))
    const {review}=verifyReview(decision.id)
    const qa=read(at('qa-public/receipt.json'))
    assert.equal(record.receipt,hash(at('qa-public/receipt.json')))
    assert.equal(qa.qaRun,record.qaRun)
    assert.equal(qa.reportHash,hash(resolve(record.run,'report.json')))
    const accepted=review.receipts[0]
    assert.equal(read(at('qa-public/seal.json')).beforeHash,beforeHash)
    assert.equal(accepted.attempt,events.find(e=>e.type==='full').attempt)
    assert.deepEqual([accepted.taskHash,accepted.kitHash,accepted.key,accepted.proof],
      [item.taskHash,item.kit,key,proof])
    for(const field of ['receivedAt','taskHash','kitHash','key','proof','proposalHash'])
      assert.equal(accepted[field],first[field])
    assert.equal(review.at,decision.at)
    assert(Date.parse(review.at)<=Date.parse(read(at('locked.json')).at))
    const signed=readRecorded(resolve(root,'review-home'),'演练',record.batch)
    assert.equal(signed.action,revision===202?'退回':'签收')
    assert.equal(signed.requestId,record.requestId)
    assert.equal(signed.time,record.at)
    assert.equal(signed.previous,t.parent?.batch)
    assert.equal((revision===202?release.history:release.published).batch,record.batch)
    events.push({type:'submit',attempt:'accepted-'+revision,at:accepted.receivedAt,proof},
      {type:'independent',attempt:qa.qaRun,at:record.receiptCheckedAt,proof:record.receipt},
      {type:'manual',attempt:'queue-'+revision,at:record.queuedAt,proof:record.batch},
      {type:revision===202?'return':'accept',attempt:signed.requestId,at:signed.time,
        proof:hash(at('review.json')),reason:'合成决定，仅核查流程'})
    Object.assign(item,{accepted:accepted.receivedAt,approved:decision.at,id:decision.id,
      run:record.run,qaRun:qa.qaRun,batch:record.batch,action:record.action})
  }
  flow.push(item)
  last=item
  tasks.push({id:'gallery',revision,task:t.task,author:'已知答案脚本',received,events,retryOf,
    category:'A',reused:['studio@1'],added:[]})
}
const batch={schemaVersion:2,batch:'隔离整链',scope:'rehearsal',tasks,fullAttempts}
const result=summarizeBatch(batch)
const [row]=result.rows,[r]=result.records
assert.equal(result.rows.length,1)
assert.equal(row.rounds,1)
assert.equal(r.refusals.length,2)
assert.equal(r.repairs.length,1)
assert.equal(r.full,4)
assert.equal(r.passed,4)
assert.equal(r.repairChecks.autonomous,0)
assert.equal(r.repairChecks.assisted,3)
assert.equal(r.pendingRetry,null)
assert.equal(result.playable.measured,0)
assert.equal(result.knownTokens,'未知')
assert.equal(result.independence,'失败')
const data={base,flow,batch,result,release:hash(resolve(root,'release/result.json'))}
writeFileSync(resolve(root,'timeline.json'),JSON.stringify(data,null,2)+'\n',{flag:'wx'})
console.log('整链演练完成',r.full,'次全检',r.refusals.length,'次技术拒收',row.rounds,'次合成退回')
