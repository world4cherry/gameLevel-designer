import {expect,it,vi} from 'vitest'
import {authorizeReturn} from './authorize'

const {decision}=vi.hoisted(()=>({decision:vi.fn()}))
vi.mock('./records/store',()=>({readRecorded:decision}))
vi.mock('../tools/handoff-approval',()=>({verifyReview:()=>({review:{
  decision:{base:'base'},receipts:[{key:'sample@2',contentHash:'delivery',proof:'inbox'}]}})}))
vi.mock('../tools/approval',()=>({loadApproval:()=>({playerHash:'player',
  members:[{key:'sample@2',delivery:'delivery',content:'content',seed:42,negative:['held']}]})}))

const record={action:'退回',key:'sample@2',batch:'batch',requestId:'event',playerHash:'player',
  contentHash:'content',submission:{id:'prior',delivery:'delivery',handoff:{proof:'inbox'}},
  operator:'内部人员',comment:'内部意见',experience:{device:'内部设备'}}
const item={id:'title',kind:'gameplay',symptom:'标题',expected:'更新',actual:'原版',evidence:'标题记录',
  seed:42,cases:['mouse/solution/solve'],files:['level.json'],paths:['/scene/title']}
const order={schemaVersion:1,items:[item]}
const run=(value:unknown=order)=>authorizeReturn('root','prior','sample@2','batch','event',value)
it('issues only the separately supplied instructions for the precise return',()=>{
  decision.mockReturnValue(record)
  expect(run()).toEqual({key:'sample@2',hash:'delivery',approval:'prior',batch:'batch',event:'event',
    instruction:JSON.stringify(order)})
  for(const changed of [{action:'签收'},{key:'sample@1'},{batch:'older'},{requestId:'older'},
    {playerHash:'other'},{contentHash:'other'},{submission:{...record.submission,id:'other'}},
    {submission:{...record.submission,delivery:'other'}},{submission:{...record.submission,handoff:undefined}}]){
    decision.mockReturnValue({...record,...changed})
    expect(()=>run()).toThrow('E_RETURN')
  }
})
it('refuses extra private fields, paths, links, mismatched plans and changes to the hit area',()=>{
  decision.mockReturnValue(record)
  expect(()=>run({...order,comment:'内部意见'})).toThrow()
  for(const patch of [{evidence:'file:///private/record'},{evidence:'https://example.test/q'},
    {evidence:'C:\\private\\case'},{seed:43},{cases:['mouse/author/unknown']},{paths:['/hitbox']}]){
    expect(()=>run({...order,items:[{...item,...patch}]})).toThrow()
  }
})

it('checks the task base and frozen negatives before issuing the repair',()=>{
  decision.mockReturnValue(record)
  const issue=(approval:string,negative:string[])=>authorizeReturn('root','prior','sample@2','batch','event',order,
    {base:{approval},plan:{negative}} as any)
  expect(()=>issue('other',['held'])).toThrow('E_RETURN /base')
  expect(()=>issue('base',[])).toThrow('E_RETURN /base')
  expect(issue('base',['held'])).toEqual(run())
})
