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
  expect(summarizeBatch(data).playable).toEqual({measured:1,pending:2,medianMs:20000})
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
