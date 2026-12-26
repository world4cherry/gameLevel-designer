import {expect,it,vi} from 'vitest'
import {readRun} from './audit'
import {snapshot} from './snapshot'
import {file,manifest,sha} from './manifest'
import {schedule,checkScope} from '../../tools/runs'
import type {Entry} from '../shared/types'

// No writes to the real R07 evidence directories.
const inputs=vi.hoisted(()=>new Map<string,Buffer>())
const run='evidence/suite-audit'
const replay='evidence/replay-audit'
vi.mock('./manifest',async original=>{
  const source=await original<typeof import('./manifest')>()
  return {...source,
    file:(p:string)=>inputs.get(p)??source.file(p),
    tree:(p:string)=>new Map([...inputs].filter(([name])=>name.startsWith(p+'/')).map(([name,b])=>[name.slice(p.length+1),b]))}
})

it('keeps the previous current run on the original history keys after promotion',async()=>{
  const entries=['L01','L02','L03'].flatMap(id=>[
    {key:id+'@4',group:'history'},{key:id+'@6',group:'current'}
  ]) as Entry[]
  const saved={scope:'current',command:['test','--all'],jobs:['L01','L02','L03'].map(id=>({id,rev:'4'}))}
  inputs.set(run+'/plan.json',Buffer.from(JSON.stringify(saved)))
  inputs.set(run+'/index.json',Buffer.from('[]'))
  inputs.set(run+'/report.json',Buffer.from('{"result":"通过"}'))
  const results=await readRun(run,entries,new Map(),'../production/levels',new Map())
  expect([...results.keys()]).toEqual(['L01@4','L02@4','L03@4'])
  for(const {report} of results.values()){
    expect(report.result).toBe('阻塞')
    expect(report.summary).toContain('旧候选')
    expect(report.proof).toBeUndefined()
  }
})

it('reconstructs the plan, verifies evidence and keeps a single-input pass distinct from full approval',async()=>{
  const levels='../production/levels'
  const args=['--id','lab','--revision','1','--case','solution']
  const {scope,jobs}=schedule(args,levels),command=['test',...args]
  const plan={scope,jobs,command,inputs:await checkScope(scope,jobs)}
  const revision=await snapshot(levels,'lab',1)
  const selected=new Map(revision.data)
  selected.set('levels/lab/1/solution.json',file(levels+'/lab/1/solution.json'))
  const content=manifest(selected)
  const build=Buffer.from('test'),buildHash=sha(build),commit='abc'
  const raw={id:'lab',revision:1,mode:'touch',kind:'solution',caseId:'solve',path:replay+'/case-1.json',
    result:'通过',seed:42,code:null}
  const summary={command:args,buildHash,commit,cases:[raw],errors:[],dirty:true}
  const evidence=[replay+'/case-1.png',replay+'/case-1.frames.json'],device='Edge 390x844 touch'
  const measured={...raw,levelId:'lab',commit,buildHash,device,evidence,
    expected:{settlements:1},actual:{settlements:1,kind:'solution',contentHash:content.hash,observedSeed:42,firstSettlementTick:24}}
  const serialize=(value:unknown)=>Buffer.from(JSON.stringify(value))
  const groupFiles=new Map([...selected,['content-0.tsv',Buffer.from(content.tsv)],['build.tsv',build],
    ['summary.json',serialize(summary)],['case-1.json',serialize(measured)],['case-1.frames.json',serialize({})],
    ['case-1.png',Buffer.from('89504e470d0a1a0a','hex')]] as [string,Buffer][])
  for(const [name,data] of groupFiles) inputs.set(replay+'/'+name,data)
  const digest=manifest(groupFiles)
  const groups=[{id:'lab',rev:'1',group:'single',count:1,path:replay,tree:digest.hash,
    digest:sha(serialize(summary)),exit:0,failed:[],errors:[]}]
  const report={scope,command,groups,cases:[{...raw,content:content.hash,build:buildHash,firstFailure:null,
    dirty:true,commit,device,group:'single',tick:24,evidence}],errors:[],result:'通过'}
  const register=()=>{
    inputs.set(run+'/plan.json',serialize(plan))
    inputs.set(run+'/run.tsv',Buffer.from(sha(serialize(plan))+'\t'+sha(serialize(groups))+'\n'))
  }
  register()
  inputs.set(run+'/1.tsv',Buffer.from(digest.tsv))
  inputs.set(run+'/index.json',serialize(groups))
  inputs.set(run+'/report.json',serialize(report))
  const entry={key:'lab@1',observeHash:buildHash} as Entry
  const audit=async()=>(await readRun(run,[entry],new Map([['lab@1',revision]]),levels,new Map(),commit)).get('lab@1')!
  const initial=await audit()
  expect(initial.report.cases?.[0].result).toBe('通过')
  expect(initial.report.cases?.[0].detail).toContain('重跑 single')
  expect(initial.report.result).toBe('阻塞')
  expect(initial.report.summary).toContain('局部')
  // Re-index each fixture exactly as a serialized R07 run, including an
  // early input failure with no firstSettlementTick at all.
  const failedCase={...raw,result:'失败',code:'E_OFFSET',firstFailure:'input'}
  const original=new Map(inputs)
  const {tick,...noTick}=report.cases[0]
  const observed=async(rowTick?:number|null,measurements={},extraSummary={},errorCode='E_OFFSET')=>{
    const row={...noTick,...failedCase,tick:rowTick}
    const errorSummary=serialize({...summary,cases:[{...failedCase,...extraSummary}]})
    const errorFiles=new Map(groupFiles)
    const actual={kind:'solution',contentHash:content.hash,observedSeed:42,...measurements}
    errorFiles.set('summary.json',errorSummary)
    errorFiles.set('case-1.json',serialize({...measured,...failedCase,actual,errorCode}))
    const errorDigest=manifest(errorFiles)
    const failedGroups=[{...groups[0],tree:errorDigest.hash,digest:sha(errorSummary),exit:1,failed:[['solve','input']]}]
    const errorGroups=serialize(failedGroups)
    for(const [name,data] of errorFiles)inputs.set(replay+'/'+name,data)
    inputs.set(run+'/1.tsv',Buffer.from(errorDigest.tsv))
    inputs.set(run+'/index.json',errorGroups)
    inputs.set(run+'/run.tsv',Buffer.from(sha(serialize(plan))+'\t'+sha(errorGroups)+'\n'))
    inputs.set(run+'/report.json',serialize({...report,groups:failedGroups,result:'失败',cases:[row]}))
    return (await audit()).report
  }
  const early=await observed()
  expect(early).toMatchObject({actual:1,result:'失败',cases:[{detail:expect.stringContaining('E_OFFSET'),
    image:expect.any(String)}]})
  expect(early.proof).toBeDefined()
  for(const extra of [null,0,24]){
    expect(await observed(extra)).toMatchObject({actual:0,result:'阻塞'})
  }
  for(const partial of [{settlements:1},{raw:{}},{tick:1},{firstSettlementTick:null}]){
    expect((await observed(undefined,partial)).actual).toBe(0)
  }
  expect((await observed(24,{},{tick:24})).actual).toBe(0)
  expect((await observed(undefined,{},{},'E_HIT')).actual).toBe(0)
  expect((await observed(null,{firstSettlementTick:null,settlements:0})).actual).toBe(1)
  expect((await observed(24,{firstSettlementTick:24,settlements:1,tick:35})).actual).toBe(1)
  for(const [firstSettlementTick,settlements] of [[null,1],[null,undefined],[0,0],[-1,1],[1.5,1],[36,1],[5,-1],[5,1.5]] as const){
    expect(await observed(firstSettlementTick,{firstSettlementTick,settlements,tick:35}))
      .toMatchObject({actual:0,result:'阻塞'})
  }
  for(const [name,data] of original)inputs.set(name,data)
  inputs.set(run+'/report.json',serialize({...report,cases:[noTick]}))
  expect((await audit()).report.actual).toBe(0)
  inputs.set(run+'/report.json',serialize(report))
  entry.observeHash='different'
  expect((await audit()).report.summary).toContain('构建')
  entry.observeHash=buildHash
  inputs.delete(replay+'/case-1.png')
  const missing=(await audit()).report
  expect(missing.summary).toContain('清单')
  expect(missing.summary).toContain('lab@1 single seed 42 touch')
  expect(missing.summary).toContain('截图')
  expect([missing.expected,missing.actual]).toEqual([1,0])
  expect(()=>initial.verify()).toThrow('原始证据')
  const failed={...report,result:'失败',cases:[{...report.cases[0],result:'失败',code:'E_TEST'}]}
  inputs.set(run+'/report.json',serialize(failed))
  const incomplete=(await audit()).report
  expect(incomplete.summary).toContain('原报告首败（证据待核）')
  expect(incomplete.summary).toContain('E_TEST')
  expect(incomplete.result).toBe('阻塞')
  expect(incomplete.actual).toBe(0)
  inputs.set(run+'/report.json',serialize(report))
  plan.jobs=[]
  register()
  expect((await audit()).report.summary).toContain('缺组')
})
