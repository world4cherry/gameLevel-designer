import {it,expect} from 'vitest'
import {summarizeBatch,type BatchLedger} from './ledger'
import example from './ledger-example.json'
const sample=()=>structuredClone(example) as BatchLedger

it('A11.10 merges revisions, preserves first failure and counts distinct assigned levels',()=>{
  const data=sample()
  expect(summarizeBatch(data)).toMatchObject({
    firstCheck:{assigned:3,evaluated:2,pending:1,rate:.5},pureData:{rate:.5},
    firstReview:{evaluated:1,pending:2,rate:0},averageReturns:1,
    elapsed:{submitted:2,medianMs:480000},playable:{pending:3,medianMs:null},
    independence:'阻塞',knownCosts:{},knownTokens:'未知'
  })
  expect(summarizeBatch(data).records[0]).toMatchObject({revisions:[1,2],repairs:[300000],full:3,passed:2})
  data.tasks=data.tasks.slice(-1)
  data.fullAttempts=[]
  expect(summarizeBatch(data)).toMatchObject({averageReturns:null,firstCheck:{rate:null},pureData:{rate:null}})
})
it('does not erase manual assistance after a successful resubmission',()=>{
  const data=sample()
  data.tasks[1].events.unshift({type:'intervention',at:'2026-12-20T01:09:00Z',attempt:'edit',
    actor:'测试人员',reason:'校准',action:'edit',detail:'人工改参数',proof:'记录',rescue:true})
  expect(summarizeBatch(data)).toMatchObject({independence:'失败',rescues:['alpha']})
  data.tasks[1].events[0].rescue=false
  expect(()=>summarizeBatch(data)).toThrow('E_RESCUE')
})
it('requires evidence of actual input for first playable, excludes draft and computes wall time',()=>{
  const data=sample(),events=data.tasks[0].events
  events.unshift({type:'draft',at:'2026-12-20T01:00:10Z',attempt:'d',exit:0,proof:'草稿'})
  expect(summarizeBatch(data).playable.measured).toBe(0)
  events.splice(1,0,{type:'playable',at:'2026-12-20T01:00:20Z',attempt:'p',proof:'就绪'})
  expect(()=>summarizeBatch(data)).toThrow('E_PROOF')
  events[1].inputProof='有效操作'
  expect(summarizeBatch(data).playable.measured).toBe(0)
  const draftHash='a'.repeat(64)
  events[0].draftHash=draftHash
  Object.assign(events[1],{draftHash,visibleAt:'2026-12-20T01:00:11Z',
    readyAt:'2026-12-20T01:00:15Z',inputAt:events[1].at})
  expect(summarizeBatch(data).playable).toEqual({measured:1,pending:2,medianMs:20000})
  events[1].draftHash='b'.repeat(64)
  expect(()=>summarizeBatch(data)).toThrow('E_PROOF')
  events[1].draftHash=draftHash
  events[1].inputAt='2026-12-20T01:00:13Z'
  expect(()=>summarizeBatch(data)).toThrow('E_ORDER')
})
it('keeps the receipt and human queue separate without implying a decision',()=>{
  const data=sample(),events=data.tasks[2].events
  const receipt={type:'independent' as const,proof:'公开回执',at:'2026-12-20T01:11:00Z',attempt:'b-qa'}
  events.push(receipt,{type:'manual',proof:'待验批',at:'2026-12-20T01:12:00Z',attempt:'b-review'})
  const result=summarizeBatch(data)
  expect(result.records[1].milestones[0].timeline.map(x=>x.elapsedMs)).toEqual([540000,600000,660000,720000])
  expect(result.firstReview.pending).toBe(2)
  events.push({...receipt,at:'2026-12-20T01:13:00Z',attempt:'late'})
  expect(()=>summarizeBatch(data)).toThrow('E_MILESTONE')
  events.length=1
  events.push(receipt)
  expect(()=>summarizeBatch(data)).toThrow('E_MILESTONE')
})
it('checks attempt inventory, evidence, timestamps, uniqueness and scope',()=>{
  const d=sample()
  d.tasks[0].events.shift()
  expect(()=>summarizeBatch(d)).toThrow('E_INVENTORY')
  const a=sample()
  a.tasks[1].events[0].type='partial'
  expect(()=>summarizeBatch(a)).toThrow('E_FULL')
  const b=sample()
  b.tasks[2].events[0].attempt='A1:first'
  expect(()=>summarizeBatch(b)).toThrow('E_ORDER')
  b.tasks[2].received='2026-02-30T01:00:00Z'
  expect(()=>summarizeBatch(b)).toThrow('E_TIME')
  expect(()=>summarizeBatch({...sample(),scope:'mixed' as any})).toThrow('E_BATCH')
})
it('keeps unproved costs unknown, separates currencies and validates counts',()=>{
  const d=sample()
  d.tasks[0].costs={model:0.2,tokens:10,currency:'USD',proof:'模拟模型'}
  d.tasks[1].costs={model:200,currency:'USD'}
  d.tasks[2].costs={assets:3,currency:'CNY',proof:'模拟素材'}
  expect(summarizeBatch(d)).toMatchObject({knownCosts:{USD:{model:0.2},CNY:{assets:3}},knownTokens:10,
    unknown:{model:3,assets:3,tokens:3}})
  for(const tokens of [1.2,-1,Number.MAX_SAFE_INTEGER+1]){
    d.tasks[0].costs.tokens=tokens
    expect(()=>summarizeBatch(d)).toThrow('E_COST')
  }
})

it('attributes repairs only with failure linkage, isolation and separate evidence',()=>{
  const data=sample()
  const stats=()=>summarizeBatch(data).records[0].repairChecks
  expect(stats()).toMatchObject({autonomous:0,passed:0,unknown:2})
  const retry=data.tasks[0].events[1],repair=data.tasks[1].events[0]
  retry.repairOf='A1:first'
  retry.independenceProof='独立复核记录甲'
  expect(stats).toThrow('E_REPAIR')
  data.scope='P03'
  data.isolationProof='隔离登记'
  expect(stats()).toMatchObject({autonomous:1,passed:1,unknown:1})
  repair.repairOf='A1:first'
  expect(stats).toThrow('E_REPAIR')
  repair.repairOf='A1:return'
  data.tasks[1].events.unshift({type:'intervention',at:data.tasks[1].received,attempt:'assist',
    actor:'工程人员',action:'edit',detail:'代改',proof:'记录',reason:'修订',rescue:true})
  expect(stats()).toMatchObject({autonomous:1,passed:1,assisted:1,unknown:0})
  repair.independenceProof='错误记录'
  expect(stats).toThrow('E_REPAIR')
})

it('requires a new revision for checks after a return or acceptance',()=>{
  for(const index of [0,1]){
    const data=sample(),events=data.tasks[index].events
    events.push({...events[0],at:events.at(-1)!.at,attempt:'late-full'})
    expect(()=>summarizeBatch(data)).toThrow('E_REVISION /closed')
  }
})

it('keeps technical refusals out of human returns and measures from initial assignment',()=>{
  const data=sample(),first=data.tasks[0]
  const refusal={type:'reject' as const,attempt:'reject-a',at:first.events[2].at,proof:'受理凭据',reason:'证据缺项'}
  data.tasks=[{...first,events:[first.events[0],first.events[1],refusal]}]
  data.fullAttempts=data.fullAttempts.slice(0,2)
  const pending=summarizeBatch(data)
  expect(pending.records[0].milestones[0].timeline.at(-1)).toMatchObject({type:'reject',elapsedMs:360000})
  expect(pending.records[0].pendingRetry).toBe('reject-a')
  expect(pending.firstReview.evaluated).toBe(0)
  expect(pending.elapsed.submitted).toBe(0)
  const next={...first,received:first.events[3].at,revision:2,retryOf:refusal.attempt,
    events:[{...first.events[1],at:'2026-12-20T01:08:00Z',attempt:'repeat',repairOf:'reject-a'},
      {...first.events[2],at:'2026-12-20T01:09:00Z'}]}
  data.tasks.push(next)
  data.fullAttempts.push('repeat')
  expect(summarizeBatch(data)).toMatchObject({averageReturns:null,elapsed:{medianMs:540000},
    records:[{pendingRetry:null,refusals:[{revision:1,attempt:'reject-a'}]}]})
  for(const patch of [{task:'其他任务'},{retryOf:undefined},{retryOf:'other'}]){
    data.tasks[1]={...next,...patch}
    expect(()=>summarizeBatch(data)).toThrow('E_RETRY')
  }
  data.tasks[1]={...next,events:next.events.slice(1)}
  expect(()=>summarizeBatch(data)).toThrow('E_FULL')
  data.tasks[1]={...next,events:[...next.events,{...refusal,attempt:'late',at:next.events[1].at}]}
  expect(()=>summarizeBatch(data)).toThrow('E_REFUSAL')
})
