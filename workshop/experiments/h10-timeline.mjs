// Recompute engineering timing from the isolated command logs and intake.
// E03 fixtures are assisted work, never independent authoring or real signoff.
import assert from 'node:assert/strict'
import {readdirSync,existsSync,writeFileSync,readFileSync} from 'node:fs'
import {resolve} from 'node:path'
import {guardOutput} from '../tools/production.ts'
import {summarizeBatch} from '../tools/ledger.ts'
import {sha} from '../workbench/catalog/manifest.ts'
import {readRecorded} from '../workbench/records/store.ts'

const root=resolve(process.argv[2])
guardOutput(root)
const read=p=>JSON.parse(readFileSync(p,'utf8'))
const tasks=[],fullAttempts=[]
for(const id of ['lab','gallery'])for(const stage of id==='lab'?['new','repair']:['new','repair','again']){
  const source=resolve(root,id+'-'+stage)
  const t=read(resolve(source,'task.json')),intake=read(resolve(source,'intake.json')).first
  const work=resolve(root,'registry',intake.snapshot)
  const session=readFileSync(resolve(source,'session.log'),'utf8')
  const received=JSON.parse(session.split('\n')[0]).at
  const revision=Number(t.key.split('@')[1])
  const events=[{type:'intervention',action:'edit',actor:'集成演练脚本',attempt:t.task+'-fixture',
    reason:'使用既有样例',detail:'注入参考答案或按授权脚本修改',rescue:true,proof:sha(session),at:received}]
  for(const name of readdirSync(resolve(work,'selfcheck')).sort()){
    const dir=resolve(work,'selfcheck',name)
    if(!existsSync(resolve(dir,'command.json')))continue
    const {op}=read(resolve(dir,'command.json'))
    const file=resolve(dir,'result.json'),result=read(file)
    const type=({draft:'draft',recheck:'partial',check:'full'})[op]
    if(!type)continue
    if(type==='full')fullAttempts.push(name)
    events.push({type,attempt:name,at:result.finished,exit:result.exitCode,proof:sha(readFileSync(file))})
  }
  events.push({type:'submit',attempt:t.task+'-received',at:intake.receivedAt,proof:intake.proof})
  if(existsSync(resolve(source,'authorized.json'))){
    const p=read(resolve(source,'authorized.json'))
    const decision=readRecorded(resolve(root,'review-home'),'演练',p.batch)
    assert.equal(decision.requestId,p.event)
    assert.equal(decision.action,'退回')
    events.push({type:'return',attempt:p.event,at:decision.time,proof:p.batch,reason:'合成退回，核对复验标题'})
  }
  tasks.push({id,task:t.task,revision,received,author:'授权样例脚本',category:'A',reused:['studio@1'],added:[],events})
}
const batch={schemaVersion:2,batch:'双轮返修演练',scope:'rehearsal',tasks,fullAttempts}
const summary=summarizeBatch(batch)
assert.equal(summary.independence,'失败')
assert.deepEqual(summary.records.map(r=>[r.full,r.passed,r.repairs.length]),[[3,2,1],[3,3,2]])
assert.deepEqual(summary.records.map(({repairChecks:r})=>[r.assisted,r.autonomous,r.passed]),[[2,0,0],[2,0,0]])
assert.equal(summary.playable.measured,0)
assert.equal(summary.firstReview.passed,0)
assert.equal(summary.knownTokens,'未知')
writeFileSync(resolve(root,'timing.json'),JSON.stringify({batch,summary},null,2)+'\n',{flag:'wx'})
console.log('timeline',fullAttempts.length,summary.records.map(r=>r.repairs))
