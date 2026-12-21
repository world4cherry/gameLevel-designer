// Isolated returns for the two E03 examples. No real home, no production decisions.
import assert from 'node:assert/strict'
import {readFileSync,writeFileSync,readdirSync} from 'node:fs'
import {resolve} from 'node:path'
import {createCatalog} from '../workbench/catalog/index.ts'
import {createStore} from '../workbench/records/store.ts'
import {authorizeReturn} from '../workbench/authorize.ts'
import {report} from '../tools/runs.ts'
import {guardOutput} from '../tools/production.ts'
import {sha} from '../workbench/catalog/manifest.ts'

const [folder,stage]=process.argv.slice(2)
assert(['new','repair','again'].includes(stage))
const root=resolve(folder),home=resolve(root,'review-home'),registry=resolve(root,'registry')
guardOutput(root)
const save=(name,data)=>writeFileSync(resolve(root,name+'.json'),JSON.stringify(data,null,2)+'\n',{flag:'wx'})
const read=name=>readFileSync(resolve(root,name),'utf8').replace(/^\uFEFF/,'')
const approved=JSON.parse(read('decision-'+stage+'/result.json')).id
const run=read('matrix-'+stage+'.log').split(/\r?\n/)[0]
assert.match(run,/^evidence\/suite-[\w-]+$/)
async function open(extra={}){
  const c=await createCatalog({archiveDir:resolve(home,'archive'),registry,approved,runs:[run],qa:[],...extra})
  const db=createStore({root:home,mode:'演练',entries:c.entries,siteHash:c.siteHash,verify:c.verify,canShare:false})
  assert(!db.state().warning,db.state().warning)
  return db
}
const db=await open()
const key='gallery@'+({new:101,repair:102,again:103}[stage])
const row=db.item(key)
assert.equal(row.status,'待验收')
assert.equal(row.author.at(-1)?.result,'通过')
assert.equal(row.independent.at(-1)?.result,'阻塞')
assert(row.blockers.length)
if(stage!=='new'){
  const before=JSON.parse(read('gallery-'+(stage==='repair'?'new':'repair')+'/authorized.json'))
  const {record}=await db.checkedExport(before.key,before.batch)
  assert.equal(record.requestId,before.event)
  assert.equal(record.action,'退回')
  assert.equal(row.comparison.key,before.key)
  assert(!db.state().entries.some(e=>e.key===before.key))
}
if(stage!=='again'){
  const receipts=[]
  for(const e of stage==='new'?db.state().entries:[row]){
    const requestId='return-'+e.id+'-'+e.revision
    const d={key:e.key,proof:e.proof,batch:e.batch,requestId,expectedSeq:0,action:'退回',
      operator:'合成评审人',viewport:'工程副本',comment:'内部演练意见，请按本次编号调整标题',
      steps:'打开样例查看开场标题',expected:'标题区分复验轮次',actual:e.title,
      evidence:'无截图，按批准数据核对',owner:'合成责任人',retest:'原种子双端复验'}
    await db.decide(d)
    await db.decide(d)
    await assert.rejects(db.decide({...d,comment:'覆盖'}))
    await assert.rejects(db.decide({...d,requestId:requestId+'-new'}))
    const {record}=await db.checkedExport(e.key,e.batch)
    assert.equal(record.comment,d.comment)
    const order={schemaVersion:1,items:[{id:'title',kind:'gameplay',symptom:'样例标题不能区分本次复验',
      expected:stage==='new'?'样例复验':'再次复验',actual:e.title,evidence:'授权父版的场景标题',
      seed:e.seed,cases:['mouse/solution/solve'],files:['level.json'],paths:['/scene/title']}]}
    const args=[home,approved,e.key,e.batch]
    assert.throws(()=>authorizeReturn(...args,requestId+'-other',order))
    assert.throws(()=>authorizeReturn(...args,requestId,{...order,operator:d.operator}))
    assert.throws(()=>authorizeReturn(...args,requestId,{...order,items:[{...order.items[0],actual:'file:///private/session'}]}))
    const parent=authorizeReturn(...args,requestId,order)
    for(const value of [d.comment,d.owner,d.operator,d.evidence])assert(!JSON.stringify(parent).includes(value))
    save(e.id+'-'+stage+'/authorized',parent)
    receipts.push({key:e.key,batch:e.batch,requestId,at:record.time,previous:record.previous,
      orderHash:sha(parent.instruction),action:record.action})
  }
  save('returns-'+stage,receipts)
}else{
  // Generate a second human-readable report from exactly one complete run.
  const hashes=()=>['plan.json','index.json','run.tsv','report.json'].map(name=>sha(readFileSync(resolve(run,name))))
  const before=hashes(),dirs=new Set(readdirSync(run))
  assert.equal(report(run).result,'通过')
  const added=readdirSync(run).filter(s=>!dirs.has(s))
  assert.equal(added.length,1)
  assert.deepEqual(hashes(),before)
  const options={reissue:added[0],reason:'演练在同次完整回放上重新生成验收报告'}
  const newer=await open(options),next=newer.item(key)
  assert.notEqual(row.batch,next.batch)
  assert.equal(next.status,'待验收')
  assert.equal(next.author.at(-1)?.result,'通过')
  assert(next.blockers.length)
  const stale={key,proof:row.proof,batch:row.batch,requestId:'stale',expectedSeq:0,action:'退回',
    operator:'旧页面',viewport:'桌面',comment:'测试',steps:'操作',expected:'拒绝',actual:'待核',owner:'演练',evidence:'未采集',retest:'全检'}
  await assert.rejects(db.decide(stale))
  const back=await open()
  assert.equal(back.item(key).batch,row.batch)
  assert.equal((await open(options)).item(key).batch,next.batch)
  assert.equal((await open()).item(key).batch,row.batch)
  save('reissue',options)
  save('report-check',{key,approved,run,original:row.batch,reissued:next.batch,before,
    newHash:sha(readFileSync(resolve(run,options.reissue,'report.json'))),pending:true,staleRejected:true})
}
console.log('review',stage,key,row.batch)
