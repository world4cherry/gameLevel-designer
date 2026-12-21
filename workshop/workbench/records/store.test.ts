import {afterEach,beforeEach,expect,it,vi} from 'vitest'
import {createHash} from 'node:crypto'
import {mkdtempSync,rmSync,readFileSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {createStore,readRecorded} from './store'
import type {Decision,Entry,Experience,Submission} from '../shared/types'

let root:string
beforeEach(()=>{root=mkdtempSync(join(tmpdir(),'r09-store-'))})
afterEach(()=>rmSync(root,{recursive:true,force:true}))
const report={result:'通过' as const,expected:2,actual:2,run:'a',summary:'已测'}
const current:Entry={key:'L01@4',id:'L01',revision:4,group:'current',goal:'',title:'test',seed:42,
  errors:[],summary:'',author:[report],independent:[report],contentHash:'a',playerHash:'b',observeHash:'c',coverHash:'d',playable:true}
const history:Entry={...current,key:'L01@3',revision:3,group:'history'}
const setup=(overrides:Partial<Parameters<typeof createStore>[0]>={})=>createStore({
  root,mode:'演练',entries:[current,history],siteHash:'site',canShare:false,verify:async()=>{},...overrides})
const sign=(store:ReturnType<typeof setup>,key=current.key):Decision=>({
  key,batch:store.item(key).batch,proof:store.item(key).proof,action:'签收',requestId:'id',expectedSeq:0,operator:'人',comment:'已核对',viewport:'390×844',confirmed:true})
const rejection={action:'退回' as const,steps:'推动',expected:'完成',actual:'未完成',owner:'关卡组',evidence:'无',retest:'重玩'}
const h01={checks:['目标理解','单指操作','反馈','视觉','难度'],style:'样例',production:'测试库'}

const promoted:Entry={...current,key:'L01@6',revision:6,contentHash:'level-six'}
const previous:Entry={...current,group:'history'}
const draft:Entry={...current,key:'L01@5',revision:5,group:'draft'}
const upgraded=[promoted,draft,previous,history,...[2,1].map(revision=>({
  ...history,revision,key:'L01@'+revision
}))]

it.each([3,4])('upgrades legacy v%i selection to the registered v6 candidate without losing decisions',async revision=>{
  const old=setup()
  old.select(3)
  const back={...sign(old,history.key),...rejection}
  await old.decide(back)
  old.select(4)
  const accepted=sign(old)
  await old.decide(accepted)
  old.select(revision)
  const home=join(root,'rehearsal')
  const cursor=join(home,'selection.json')
  // The original index format stored only the selected revision and batches.
  const {value}=JSON.parse(readFileSync(cursor,'utf8'))
  delete value.roster
  const checksum=createHash('sha256').update(JSON.stringify(value)).digest('hex')
  writeFileSync(cursor,JSON.stringify({value,checksum}))
  const files=[back,accepted].flatMap(d=>['registration','decision','receipt'].map(s=>join(home,d.batch+'.'+s+'.json')))
  const original=files.map(file=>readFileSync(file))
  const store=setup({entries:upgraded})
  expect(store.state().warning).toBeUndefined()
  expect(store.state().rehearsal).toEqual({candidate:6,baseline:4,selected:6})
  expect(store.state().entries.filter(e=>e.group==='current').map(e=>e.key)).toEqual([promoted.key])
  expect(store.state().entries.filter(e=>e.group==='history').map(e=>e.revision)).toEqual([4,3,2,1])
  expect(store.item(promoted.key).status).toBe('待验收')
  expect(store.item(previous.key)).toMatchObject({status:'已签收',readonly:true,batch:accepted.batch})
  expect(store.exportRecords(history.key,back.batch).record.action).toBe('退回')
  expect(store.exportRecords(previous.key,accepted.batch).record.previous).toBe(back.batch)
  expect(files.map(file=>readFileSync(file))).toEqual(original)
  expect(()=>store.select(3)).toThrow()
  expect(()=>store.select(5)).toThrow()
  await expect(store.decide(sign(store,draft.key))).rejects.toThrow()
  expect(store.select(4).rehearsal?.selected).toBe(4)
  const restarted=setup({entries:upgraded})
  expect(restarted.item(current.key).group).toBe('current')
  expect(restarted.select(6).rehearsal?.selected).toBe(6)
  expect(restarted.fresh().rehearsal?.selected).toBe(6)
  expect(setup({entries:upgraded}).exportRecords(previous.key,accepted.batch).record.action).toBe('签收')
})
it('invalidates the previous roster whenever the production candidate advances',()=>{
  const before=setup()
  before.select(4)
  const after=setup({entries:upgraded})
  expect(after.state().rehearsal?.selected).toBe(6)
  expect(before.state().warning).toBeTruthy()
  expect(()=>before.select(3)).toThrow()
  expect(()=>setup({entries:upgraded,revision:5})).toThrow()
  const changed=setup({entries:[{...promoted,revision:8,key:'L01@8'},{...promoted,group:'history'},previous,draft]})
  expect(changed.state().rehearsal).toEqual({candidate:8,baseline:6,selected:8})
})
it('never substitutes a draft, an earlier group or a partial history for the paired rehearsal',()=>{
  const other={...promoted,id:'L02',key:'L02@6'}
  for(const entries of [[...upgraded,other],[promoted,draft],[promoted,{...previous,playable:false},history]]){
    const s=setup({entries})
    expect(s.state().rehearsal).toBeUndefined()
    expect(()=>s.select(4)).toThrow()
    expect(s.item(promoted.key).group).toBe('current')
  }
})
it('does not replace the old selection when a receipt is corrupt during upgrade',async()=>{
  const old=setup()
  old.select(3)
  const back={...sign(old,history.key),...rejection}
  await old.decide(back)
  const home=join(root,'rehearsal'),cursor=join(home,'selection.json')
  const original=readFileSync(cursor)
  writeFileSync(join(home,back.batch+'.receipt.json'),'incomplete')
  const damaged=setup({entries:upgraded})
  expect(damaged.state().warning).toBeTruthy()
  expect(damaged.item(promoted.key).readonly).toBe(true)
  expect(()=>damaged.select(4)).toThrow()
  expect(readFileSync(cursor)).toEqual(original)
})
it('persists the selected rehearsal, old rejection, linked retest and separate exports',async()=>{
  let s=setup()
  s.select(3)
  const back={...sign(s,history.key),...rejection}
  await s.decide(back)
  s=setup()
  expect(s.item(history.key).group).toBe('current')
  await expect(s.decide(sign(s,history.key))).rejects.toThrow()
  s.select(4)
  await s.decide(sign(s))
  expect(s.exportRecords(current.key).record.previous).toBe(back.batch)
  const batch=s.item(current.key).batch
  s.fresh()
  const after=setup()
  expect(after.exportRecords(current.key,batch).record.action).toBe('签收')
  expect(after.item(current.key).status).toBe('待验收')
  expect(setup({mode:'正式'}).item(current.key).archived).toEqual([])
})
it('requires a full formal checklist and complete current evidence',async()=>{
  for(const opts of [{},{entries:[{...current,independent:[]}],gates:()=>[]},
    {entries:[{...current,author:[{...report,actual:1}]}],gates:()=>[]}]){
    const s=setup({mode:'正式',...opts})
    await expect(s.decide(sign(s))).rejects.toThrow()
    expect(s.item(current.key).reviews).toHaveLength(0)
  }
  const s=setup({mode:'正式',gates:()=>[]})
  expect(()=>s.fresh()).toThrow()
  expect(()=>s.select(3)).toThrow()
  await expect(s.decide(sign(s))).rejects.toThrow('H01')
  await s.decide({...sign(s),h01})
  expect(s.exportRecords(current.key).mode).toBe('正式')
})
it('rechecks the checklist at write time and rejects a lost proof',async()=>{
  let omitted=false
  const s=setup({mode:'正式',gates:()=>omitted?['已撤下']:[],verify:async()=>{omitted=true}})
  await expect(s.decide({...sign(s),h01})).rejects.toThrow('已撤下')
  const verify=vi.fn().mockRejectedValue(Error('证据已变化'))
  const other=setup({verify})
  await expect(other.decide(sign(other))).rejects.toThrow('证据已变化')
  expect(other.item(current.key).status).toBe('待验收')
})
it('blocks writes when a decision is missing, even with an intact registration',async()=>{
  const s=setup()
  const d={...sign(s),...rejection}
  await s.decide(d)
  rmSync(join(root,'rehearsal',d.batch+'.decision.json'))
  const other=setup()
  expect(other.state().warning).toBeTruthy()
  expect(other.item(d.key).readonly).toBe(true)
  await expect(other.decide(sign(other))).rejects.toThrow()
})
it('restores the same rejection after temporary missing inputs and player rollback',async()=>{
  const s=setup(),d={...sign(s),...rejection}
  await s.decide(d)
  for(const change of [{playable:false,errors:['缺封面'],contentHash:''},{playerHash:'new'}]){
    setup({entries:[{...current,...change}]})
    const back=setup()
    expect(back.item(d.key).batch).toBe(d.batch)
    expect(back.item(d.key).status).toBe('已退回')
    await expect(back.decide(sign(back))).rejects.toThrow()
  }
})
it('invalidates old confirmation material without changing the original decision',async()=>{
  const mode='正式' as const,gates=()=>[]
  const s=setup({mode,gates,gateHash:'a'})
  const old={...sign(s),h01}
  const next=setup({mode,gates,gateHash:'b'})
  await expect(next.decide(old)).rejects.toThrow('材料')
  await next.decide({...sign(next),h01})
  const lost=setup({mode})
  expect(lost.item(old.key).status).toBe('不可核验')
  expect(lost.exportRecords(old.key).record.action).toBe('签收')
})
it('allows a retry but refuses divergent decisions, empty remarks and historical writes',async()=>{
  const s=setup()
  const d=sign(s)
  await expect(s.decide({...d,confirmed:false})).rejects.toThrow()
  await expect(s.decide({...d,...rejection,steps:' '})).rejects.toThrow()
  await expect(s.decide(sign(s,history.key))).rejects.toThrow()
  await Promise.all([s.decide(d),s.decide(d)])
  await expect(s.decide({...d,comment:'不同意见'})).rejects.toThrow()
  await expect(s.decide({...d,requestId:'other'})).rejects.toThrow()
  expect(setup().item(d.key).reviews).toHaveLength(1)
})
it('does not accept an obsolete player, a conflicting revision or an outdated tab',async()=>{
  const s=setup()
  const d=sign(s)
  const newer=setup({entries:[{...current,playerHash:'new'}]})
  await expect(s.decide(d)).rejects.toThrow()
  await expect(newer.decide(d)).rejects.toThrow()
  await newer.decide(sign(newer))
  expect(setup({entries:[{...current,playerHash:'new'}]}).item(current.key).status).toBe('已签收')
  expect(setup({entries:[{...current,contentHash:'new-data'}]}).item(current.key).playable).toBe(false)
})
it('retains last good data on corruption and recovers from a backup',async()=>{
  const s=setup()
  const d=sign(s)
  await s.decide(d)
  const path=join(root,'rehearsal',d.batch+'.decision.json')
  const saved=readFileSync(path)
  writeFileSync(path,'partial')
  const bad=setup()
  expect(bad.state().warning).toBeTruthy()
  expect(()=>bad.exportRecords(d.key)).toThrow()
  await expect(bad.decide(d)).rejects.toThrow()
  expect(readFileSync(path,'utf8')).toEqual('partial')
  writeFileSync(path,saved)
  expect(setup().exportRecords(d.key).record.comment).toBe(d.comment)
})
it('revalidates a decision during a running session and on export',async()=>{
  let available=true
  const s=setup({verify:async()=>{if(!available)throw Error('missing')}})
  const d=sign(s)
  await s.decide(d)
  available=false
  expect((await s.checkedState()).entries[0].status).toBe('不可核验')
  const data=await s.checkedExport(d.key)
  expect(data.verification).toBe('不可核验')
  expect(data.record.action).toBe('签收')
  available=true
  expect((await s.checkedState()).entries[0].status).toBe('已签收')
})
it('never acknowledges a failed write and permits a retry after storage recovery',async()=>{
  const s=setup(),d=sign(s)
  const lock=join(root,'rehearsal',d.batch+'.decision.json.lock')
  writeFileSync(lock,'occupied')
  await expect(s.decide(d)).rejects.toThrow('未保存')
  expect(s.item(d.key).status).toBe('待验收')
  rmSync(lock)
  await s.decide(d)
  expect(s.exportRecords(d.key).record.requestId).toBe(d.requestId)
})

function approved(e:Entry,id:string,parent:NonNullable<Submission['handoff']>['parent']=null):Entry{
  const proof='author-'+e.key
  const submission:Submission={id,dataRef:'H10-'+id,defaultKey:e.key,source:'base',range:'range',matrix:'matrix',
    delivery:'delivery-'+e.key,observe:'observe',runs:[report],authors:[{...report,proof}],
    handoff:{proof,parent,changes:'调整提示',attempt:'check',taskHash:'task',proposalHash:'proposal'}}
  return {...e,group:'current',submission,selfchecks:[{...report,proof}]}
}
const openApproved=(entry:Entry)=>setup({entries:[entry]})
it('links the exact hidden parent event, rejecting lookalike returns and request reuse',async()=>{
  const old=approved(history,'old')
  const first=openApproved(old)
  const back={...sign(first,history.key),...rejection,requestId:'back'}
  for(const requestId of ['_x','x'.repeat(97)])
    await expect(first.decide({...back,requestId})).rejects.toThrow('退回事件编号')
  await first.decide(back)
  const other=openApproved({...old,author:[{...report,reportHash:'new-report'}]})
  const later={...sign(other,history.key),...rejection,requestId:'other',comment:'不同批次的意见'}
  await other.decide(later)
  const parent={approval:'old',key:history.key,hash:old.submission!.delivery!,batch:back.batch,event:back.requestId,instruction:'公开意见'}
  const child=(p:typeof parent)=>openApproved({...approved(current,'new',p),
    comparison:{key:history.key,title:'原版',id:'old',playerHash:history.playerHash,contentHash:history.contentHash,
      siteHash:'site',reviews:[]}})
  for(const change of [{approval:'another'},{key:'L01@2'},{hash:'other'},{batch:later.batch},{event:later.requestId}]){
    const wrong=child({...parent,...change})
    expect(wrong.item(current.key).comparison?.reviews).toEqual([])
    await expect(wrong.decide(sign(wrong))).rejects.toThrow()
  }
  const s=child(parent),d=sign(s)
  expect(s.state().entries).toHaveLength(1)
  expect(s.item(current.key).comparison?.reviews).toMatchObject([{batch:back.batch,requestId:back.requestId}])
  expect(s.exportRecords(history.key,back.batch).record).toEqual(readRecorded(root,'演练',back.batch))
  expect(()=>s.exportRecords(history.key,later.batch)).toThrow()
  expect(()=>readRecorded(root,'正式',back.batch)).toThrow()
  expect(()=>readRecorded(root,'演练','../'+back.batch)).toThrow()
  await expect(s.decide({...d,requestId:back.requestId})).rejects.toThrow('请求编号')
  await s.decide(d)
  await s.decide(d)
  expect(readRecorded(root,'演练',d.batch)).toMatchObject({previous:back.batch,submission:{handoff:{parent}},
    roles:{selfcheck:'通过',integration:'通过',independent:'通过'}})
  expect(readRecorded(root,'演练',back.batch)).toMatchObject({action:'退回',comment:back.comment})
})

it('reuses the approved batch across X-Y-X while invalidating the old writer during verification',async()=>{
  const x=approved(current,'x'),y=approved(current,'y')
  const first=setup({entries:[x],verify:async()=>{openApproved(y);openApproved(x)}})
  const d=sign(first)
  await expect(first.decide(d)).rejects.toThrow()
  const fresh=openApproved(x)
  expect(fresh.item(current.key)).toMatchObject({batch:d.batch,proof:d.proof,status:'待验收',reviews:[]})
  await expect(fresh.decide({...d,expectedSeq:1})).rejects.toThrow()
  await fresh.decide(d)
  const other=openApproved(y)
  expect(other.item(current.key)).toMatchObject({status:'待验收',reviews:[],archived:[{batch:d.batch}]})
  expect(openApproved(x).item(current.key)).toMatchObject({status:'已签收',batch:d.batch})
})

it('blocks H10 without author evidence even with green integration and independent results',async()=>{
  const x=approved(current,'x')
  expect(()=>setup({mode:'正式',entries:[x]})).toThrow('仅供演练')
  for(const e of [{...x,submission:{...x.submission!,handoff:undefined}},{...x,selfchecks:[]},
    {...x,selfchecks:[{...report,proof:'other'}]},{...x,selfchecks:[{...x.selfchecks![0],actual:1}]}]){
    const s=openApproved(e)
    expect(s.item(current.key).blockers.join()).toContain('作者')
    await expect(s.decide(sign(s))).rejects.toThrow()
  }
})

it('keeps manual observations versioned, distinguishing zero from unknown',async()=>{
  const s=setup(),d=sign(s)
  const experience:Experience={key:d.key,source:'负责人手记',device:null,operations:2,attempts:1,undo:0,reset:null,
    seconds:12.5,opinions:{理解目标:'明白',操作:null,挑战:null,公平:null,反馈:null,错误恢复:null,美术:null,完成体验:null}}
  for(const change of [{key:'other'},{undo:-1},{operations:1.5},{seconds:Infinity},{opinions:{}},
    {source:'估算'},{device:'a'.repeat(201)},{opinions:{...experience.opinions,美术:' '.repeat(4)}}])
    await expect(s.decide({...d,experience:{...experience,...change} as Experience})).rejects.toThrow('手记')
  await s.decide({...d,experience})
  expect(readRecorded(root,'演练',d.batch).experience).toEqual(experience)
  await expect(s.decide({...d,experience:{...experience,seconds:11}})).rejects.toThrow('重复请求')
})
