// Deliberately limited to the two accepted E03 copies. The QA reviewer
// supplies a public seal before playback and a receipt after verification.
import assert from 'node:assert/strict'
import {readFileSync,writeFileSync,existsSync} from 'node:fs'
import {resolve,basename} from 'node:path'
import {createCatalog} from '../workbench/catalog/index.ts'
import {createStore,readRecorded} from '../workbench/records/store.ts'
import {authorizeReturn} from '../workbench/authorize.ts'
import {file,json,sha} from '../workbench/catalog/manifest.ts'
import {loadApproval,checkReceipt,checkLive} from '../tools/approval.ts'
import {approveIntake,verifyReview} from '../tools/handoff-approval.ts'
import {guardOutput} from '../tools/production.ts'
import {registeredReceipts} from '../tools/handoff-register.ts'

const [op,folder,revision,base]=process.argv.slice(2)
assert(['202','204'].includes(revision))
const root=resolve(folder),registry=resolve(root,'registry'),home=resolve(root,'review-home')
guardOutput(root)
const first=revision==='202',key='gallery@'+revision,dir=resolve(root,'gallery-'+revision)
const path=name=>resolve(dir,name)
const read=p=>json(file(p))
const save=(name,data)=>writeFileSync(path(name+'.json'),JSON.stringify(data,null,2)+'\n',{flag:'wx'})
const prior=name=>read(resolve(root,'gallery-202',name+'.json'))
const task=read(path('task.json'))
assert.equal(task.key,key)
assert.equal(task.purpose,'rehearsal')
assert.equal(task.base.approval,base)
const baseline=read(resolve(root,'baseline.json'))
assert.equal(baseline.base,base)
assert(Date.parse(baseline.created)<=Date.parse(task.issuedAt))
assert.equal(task.retry.key,'gallery@'+(Number(revision)-1))
const previous=first?null:prior('decision').id
if(first)assert.equal(task.parent,null)
else{
  assert.deepEqual(task.parent,prior('authorized'))
  assert.equal(task.parent.approval,previous)
  const returned=readRecorded(home,'演练',task.parent.batch)
  assert.equal(returned.action,'退回')
  assert.equal(returned.requestId,task.parent.event)
}
const intake=read(path('intake.json'))
assert.deepEqual(intake.first,intake.again)
assert.equal(intake.first.key,key)
const deliveries=registeredReceipts(registry)
assert.deepEqual(deliveries.map(row=>row.key),first?[key]:['gallery@202',key])
assert.equal(deliveries.at(-1).proof,intake.first.proof)
if(op==='approve'){
  const plan={label:'chain-'+revision,actor:'隔离演练集成者',source:'既有样例单成员回归，上限 80,000 逻辑字节',
    base,previous,defaultKey:key,collection:80000,members:[{key,proof:intake.first.proof,classification:'A',
      reason:'复用既有组件与基座',random:false,negative:['held'],limits:{}}]}
  const kits=[path('kit')]
  if(!first)assert.throws(()=>approveIntake(registry,{...plan,previous:null},kits),/orphan/)
  const id=approveIntake(registry,plan,kits)
  assert.equal(approveIntake(registry,plan,kits),id)
  const {review,chain}=verifyReview(id)
  assert.deepEqual(chain,first?[id]:[id,previous])
  assert.equal(review.receipts[0].proof,intake.first.proof)
  const a=loadApproval(id)
  assert.equal(a.matrix.length,9)
  assert.equal(a.members[0].parent,first?null:'gallery@202')
  save('decision',{id,plan,chain,at:review.at,usage:review.usage,player:a.playerHash,observe:a.observeHash,matrix:a.matrixHash})
  console.log('批准后等待独立封存',key,id)
}else{
  const {id}=read(path('decision.json')),a=loadApproval(id)
  checkLive(a)
  assert.equal(verifyReview(id).review.receipts[0].proof,intake.first.proof)
  const seal=path('qa-public/seal.json'),receipt=path('qa-public/receipt.json')
  const sealed=read(seal)
  assert.equal(sealed.approval,id)
  assert.equal(sealed.beforeHash,baseline.beforeHash)
  assert(Date.parse(sealed.created)>=Date.parse(read(path('decision.json')).at))
  assert.match(sealed.planHash,/^[a-f0-9]{64}$/)
  assert(Date.parse(sealed.created)<=Date.now())
  if(op==='sealed'){
    assert(!existsSync(path('matrix.log'))&&!existsSync(receipt))
    save('locked',{id,seal:sha(file(seal)),at:new Date().toISOString()})
    console.log(id)
  }else{
    assert.equal(op,'review')
    const locked=read(path('locked.json'))
    assert.equal(locked.id,id)
    assert.equal(locked.seal,sha(file(seal)))
    const run=readFileSync(path('matrix.log'),'utf8').replace(/^\uFEFF/,'').split(/\r?\n/)[0]
    assert.match(run,/^evidence\/suite-\d{13}-[\w-]+$/)
    assert(Number(basename(run).split('-')[1])>=Date.parse(locked.at))
    const qa=read(receipt)
    checkReceipt(id,a,sealed,qa,basename(run),sha(file(resolve(run,'index.json'))))
    assert.equal(qa.reportHash,sha(file(resolve(run,'report.json'))))
    const receiptCheckedAt=new Date().toISOString()
    const catalog=await createCatalog({archiveDir:resolve(home,'archive'),registry,approved:id,runs:[run],seal,qa:[receipt]})
    const open=()=>createStore({root:home,mode:'演练',entries:catalog.entries,siteHash:catalog.siteHash,
      verify:catalog.verify,canShare:false})
    const db=open(),row=db.item(key)
    assert.equal(row.status,'待验收')
    assert.equal(row.reviews.length,0)
    assert.deepEqual(row.blockers,[])
    if(!first){
      assert.notEqual(row.batch,task.parent.batch)
      assert.equal(row.comparison.reviews[0].requestId,task.parent.event)
      assert.equal(row.title,'返修复验')
    }
    const queuedAt=new Date().toISOString()
    const requestId='simulated-'+revision,common={key,requestId,batch:row.batch,proof:row.proof,
      expectedSeq:0,operator:'隔离演练脚本',viewport:'合成决定，无人工体验'}
    const decision=first?{...common,action:'退回',comment:'内部合成退回，请标出复验用途',
      steps:'打开授权父版查看开场',expected:'标题标识复验',actual:row.title,
      evidence:'合成操作，未采集截图',owner:'演练集成者',retest:'同种子双端与偏移'}:
      {...common,action:'签收',confirmed:true,comment:'本次脚本仅验证状态流转，未取得真实试玩意见'}
    await db.decide(decision)
    await db.decide(decision)
    const reloaded=open()
    const {record,verification}=await reloaded.checkedExport(key,row.batch)
    assert.equal(verification,first?'已退回':'已签收')
    assert.equal(record.previous,task.parent?.batch)
    assert.deepEqual(record.roles,{selfcheck:'通过',integration:'通过',independent:'通过'})
    assert.equal(record.experience,undefined)
    if(first){
      const order={schemaVersion:1,items:[{id:'title',kind:'gameplay',symptom:'样例标题未标复验用途',
        expected:'返修复验',actual:row.title,evidence:'授权父版场景标题',seed:row.seed,
        cases:['mouse/solution/solve'],files:['level.json'],paths:['/scene/title']}]}
      const parent=authorizeReturn(home,id,key,row.batch,requestId,order)
      assert(!parent.instruction.includes(decision.comment))
      save('authorized',parent)
    }
    save('review',{key,batch:row.batch,requestId,previous:record.previous,action:record.action,
      approval:id,run,receiptCheckedAt,queuedAt,at:record.time,roles:record.roles,qaRun:qa.qaRun,receipt:sha(file(receipt)),
      simulation:true,experience:null})
    console.log(key,verification,row.batch)
  }
}
