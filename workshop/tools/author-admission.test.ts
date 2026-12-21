import {afterEach,beforeEach,expect,it,vi} from 'vitest'
import {mkdtempSync,mkdirSync,writeFileSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {sha} from '../workbench/catalog/manifest'
import {taskHash,type HandoffTask} from './handoff.ts'
import {issueTask,bindKit,acceptTask,recordFailure,revokeTask,beforeAuthor} from './handoff-register'
import {preseal,verifySeal} from './author-admission'

const hash=(x:string)=>sha(x)
const kit=hash('probe')
const bytes=(v:unknown)=>Buffer.from(JSON.stringify(v))
function probe():HandoffTask{
  return {schemaVersion:2,scope:'H10',purpose:'rehearsal',task:'probe',version:1,key:'probe@1',
    session:'marker',brief:'中性标记，勿启动制作',seed:1,issuedAt:'2026-01-01T00:00:00.000Z',
    expiresAt:'2026-01-01T01:00:00.000Z',parent:null,retry:null,budget:{},
    base:{approval:hash('base'),origin:{dirty:true,commit:'c'.repeat(40)},players:{release:hash('p'),observe:hash('o')}},
    plan:{negative:['n001','n002'],mouse:'1280x720',touch:'390x844',layouts:['360x800','430x932']}}
}
let root:string,task:HandoffTask
const plan=()=>({taskHash:taskHash(task),success:['marker-A'],forbidden:['marker-B'],observations:['marker-C'],
  tolerances:['marker-D'],additional:['marker-E'],stop:['marker-F']})
beforeEach(()=>{
  vi.useFakeTimers({toFake:['Date']})
  vi.setSystemTime(new Date('2026-01-01T00:01:00Z'))
  root=mkdtempSync(join(tmpdir(),'发包前 核验-'))
  task=probe()
  issueTask(root,task)
  bindKit(root,task,kit)
})
afterEach(()=>{vi.useRealTimers();rmSync(root,{recursive:true,force:true})})

it('binds exact private bytes without exposing the expectation or permitting new fields',()=>{
  const raw=bytes(plan()), seal=bytes(preseal(task,kit,raw))
  const date=beforeAuthor(root,task,kit)
  expect(verifySeal(task,kit,date,seal,sha(seal)).planHash).toBe(sha(raw))
  expect(seal.toString()).not.toContain('marker-A')
  for(const value of [{...plan(),additional:[]},{...plan(),stop:[' ']},{...plan(),taskHash:hash('wrong')}]){
    expect(()=>preseal(task,kit,bytes(value))).toThrow(/private/)
  }
  const extra=bytes({...preseal(task,kit,raw),release:true})
  expect(()=>verifySeal(task,kit,date,extra,sha(extra))).toThrow(/binding/)
})
it('rejects semantic, missing or reordered negative slots',()=>{
  for(const ids of [['held'],['n001','n003'],['n002','n001']]){
    task.plan.negative=ids
    expect(()=>preseal(task,kit,bytes(plan()))).toThrow(/negative/)
  }
})
it('rejects swapped packages, sessions, reviewer pins, and backdated or future receipts',()=>{
  const seal=preseal(task,kit,bytes(plan())),raw=bytes(seal),at=beforeAuthor(root,task,kit)
  expect(()=>verifySeal(task,kit,at,raw,hash('other'))).toThrow(/pin/)
  expect(()=>verifySeal({...task,session:'other'},kit,at,raw,sha(raw))).toThrow(/binding/)
  expect(()=>verifySeal(task,hash('other'),at,raw,sha(raw))).toThrow(/binding/)
  for(const created of [task.issuedAt,'2026-01-01T00:01:01.000Z','invalid']){
    const wrong=bytes({...seal,created})
    expect(()=>verifySeal(task,kit,at,wrong,sha(wrong))).toThrow(/time/)
  }
  vi.setSystemTime(new Date(task.expiresAt))
  expect(()=>verifySeal(task,kit,at,raw,sha(raw))).toThrow(/inactive/)
})
it('refuses a revoked kit or wrong digest',()=>{
  expect(()=>beforeAuthor(root,task,hash('other'))).toThrow(/kit/)
  revokeTask(root,task)
  expect(()=>beforeAuthor(root,task,kit)).toThrow(/inactive/)
})
it('cannot retroactively authorize after receipt but normal retries are idempotent',()=>{
  const first=acceptTask(root,task,kit,hash('proposal'))
  expect(()=>beforeAuthor(root,task,kit)).toThrow(/already-attempted/)
  expect(acceptTask(root,task,kit,hash('proposal'))).toEqual(first)
})
it('blocks even a failed intake attempt',()=>{
  const issue='issue-123abc',dir=join(root,'h10-issues',issue)
  mkdirSync(dir,{recursive:true})
  writeFileSync(join(dir,'issue.json'),bytes({issue,task:task.task,key:task.key,taskHash:taskHash(task),
    kitHash:kit,attempt:'1767225660000-abc123',proof:hash('trace'),error:'marker',at:new Date().toISOString()}))
  recordFailure(root,task,kit,issue)
  expect(()=>beforeAuthor(root,task,kit)).toThrow(/already-attempted/)
})
