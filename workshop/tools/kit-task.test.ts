import {cpSync,mkdirSync,mkdtempSync,readdirSync,readFileSync,rmSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {resolve} from 'node:path'
import {afterEach,beforeEach,expect,it} from 'vitest'
import {taskHash,type HandoffTask} from './handoff.ts'
import {assignment,initialize,readChanges,draftStatus} from './kit-task'
import {verifyDelivery} from './production'
import {refreshDraft} from './kit-refresh'

const hash='a'.repeat(64)
function task():HandoffTask{
  return {schemaVersion:2,scope:'H10',purpose:'rehearsal',task:'practice',version:1,key:'lab@1',seed:42,
    session:'session',issuedAt:'2000-01-01T00:00:00Z',expiresAt:'2100-01-01T00:00:00Z',brief:'复演',
    base:{approval:hash,origin:{commit:'a'.repeat(40),dirty:true},players:{release:hash,observe:'b'.repeat(64)}},
    parent:null,budget:{},plan:{negative:['idle','held','edge'],mouse:'1280x720',touch:'390x844',layouts:['360x800','430x932']},
    retry:null}
}
let root:string,kit:string,work:string
const write=(path:string,value:unknown)=>writeFileSync(path,JSON.stringify(value))
beforeEach(()=>{
  root=mkdtempSync(resolve(tmpdir(),'任务 演练-'))
  kit=resolve(root,'kit')
  work=resolve(root,'work')
  mkdirSync(kit)
})
afterEach(()=>rmSync(root,{recursive:true,force:true}))
it('requires the exact task and base in the kit, and leaves legacy packages unassigned',()=>{
  const t=task()
  write(resolve(kit,'kit.json'),{scope:'E03',schemaVersion:1})
  expect(assignment(kit)).toBeNull()
  write(resolve(kit,'task.json'),t)
  write(resolve(kit,'kit.json'),{scope:'H10',schemaVersion:2,role:'author',taskHash:taskHash(t),
    players:t.base.players,origin:t.base.origin,budget:t.budget})
  expect(assignment(kit)).toEqual(t)
  write(resolve(kit,'task.json'),{...t,session:'replaced'})
  expect(()=>assignment(kit)).toThrow(/E_BINDING/)
})
it('only creates a blank draft once and requires the actual changes and cost note',()=>{
  const t=task()
  const draft=initialize(kit,work,t)
  expect(draft.missing).toEqual(['level.json','solution.json','acceptance.json'])
  expect(readdirSync(resolve(work,draft.path))).toEqual([])
  expect(()=>initialize(kit,work,t)).toThrow()
  const file=resolve(work,'data/changes.json')
  for(const value of [{changes:' '},{changes:'修订',cost:0},{changes:'新增',cost:'未知',signed:true}]){
    write(file,value)
    expect(()=>readChanges(work)).toThrow()
  }
  write(file,{changes:'新增',cost:'未知'})
  expect(readChanges(work).cost).toBe('未知')
  expect(draftStatus(t,work).needsChanges).toBe(false)
})
it('checks the authorized parent, imports only editable sources and never modifies the parent',()=>{
  const path=resolve(kit,'parent/levels/lab/1')
  cpSync(resolve('../production/levels/lab/1'),path,{recursive:true})
  write(resolve(path,'resources.json'),verifyDelivery(path,{draft:true}).resources)
  const dig=verifyDelivery(path).info.hash
  const t=task()
  t.key='lab@2'
  t.parent={key:'lab@1',hash,approval:hash,batch:'b',event:'e',instruction:'复核'}
  expect(()=>initialize(kit,work,t)).toThrow(/parent\/hash/)
  t.parent.hash=dig
  const status=initialize(kit,work,t)
  const dir=resolve(work,status.path)
  expect(status.missing).toEqual([])
  expect(status.remaining).toEqual(['preview.webp','resources.json'])
  expect(readdirSync(dir).sort()).toEqual(['acceptance.json','level.json','solution.json'])
  for(const name of readdirSync(dir))expect(JSON.parse(readFileSync(resolve(dir,name),'utf8')).revision).toBe(2)
  expect(verifyDelivery(path).info.hash).toBe(dig)
})

function priorDraft(){
  const t=task()
  const checks=resolve(work,'selfcheck'),dir=resolve(work,'data/levels/lab/1')
  cpSync(resolve('../production/levels/lab/1'),dir,{recursive:true})
  write(resolve(dir,'resources.json'),verifyDelivery(dir,{draft:true}).resources)
  write(resolve(work,'data/changes.json'),{changes:'更正样例验证记录',cost:'未知'})
  const info=verifyDelivery(dir).info
  const capture='1700000000000-prev'
  const earlier=resolve(checks,capture),check=resolve(checks,'1700000000200-check')
  const attempt=resolve(checks,'1700000000500-now')
  for(const path of [earlier,check,attempt])mkdirSync(path,{recursive:true})
  write(resolve(checks,'lab@1.capture.json'),{kitHash:hash,hash:info.hash,attempt:capture})
  write(resolve(earlier,'command.json'),{op:'cover',args:[t.key],issued:hash})
  write(resolve(earlier,'result.json'),{exitCode:0,kitHash:hash,stdout:JSON.stringify(info),finished:'2026-01-01T00:01:00Z'})
  cpSync(resolve(dir,'preview.webp'),resolve(earlier,'release.webp'))
  write(resolve(check,'command.json'),{op:'check',args:[t.key,t.task],issued:hash,started:'2026-01-01T00:02:00Z'})
  write(resolve(check,'result.json'),{kitHash:hash,exitCode:1})
  const fix=()=>{
    const file=resolve(dir,'solution.json')
    const solution=JSON.parse(readFileSync(file,'utf8'))
    solution.timeoutMs+=100
    write(file,solution)
  }
  return {t,dir,attempt,earlier,check,fix}
}

it('archives only owned derivatives of a corrected draft, keeping previous attempts intact',async()=>{
  const {t,dir,attempt,earlier,check,fix}=priorDraft()
  fix()
  await refreshDraft(work,attempt,t,hash,async compose=>{
    expect(compose).toBe(false)
    expect(readdirSync(dir).sort()).toEqual(['acceptance.json','level.json','solution.json'])
  })
  expect(readdirSync(resolve(attempt,'archived')).sort()).toEqual(['lab@1.capture.json','preview.webp','resources.json'])
  expect(readFileSync(resolve(earlier,'release.webp'))).toEqual(readFileSync(resolve(attempt,'archived/preview.webp')))
  expect(JSON.parse(readFileSync(resolve(check,'result.json'),'utf8')).exitCode).toBe(1)
})
it('rejects unchanged, incomplete or unrelated derivatives without moving files',async()=>{
  const {t,dir,attempt,fix}=priorDraft()
  const run=()=>refreshDraft(work,attempt,t,hash,async()=>{})
  await expect(run()).rejects.toThrow(/unchanged/)
  fix()
  mkdirSync(resolve(work,'data/models'))
  await expect(run()).rejects.toThrow(/models/)
  write(resolve(dir,'preview.webp'),{})
  await expect(run()).rejects.toThrow(/preview/)
  expect(readdirSync(attempt)).toEqual([])
})
it('restores old derivatives and isolates partial replacements when recapture fails',async()=>{
  const {t,dir,attempt,earlier,fix}=priorDraft()
  fix()
  await expect(refreshDraft(work,attempt,t,hash,async()=>{
    write(resolve(dir,'preview.webp'),{})
    throw Error('capture failed')
  })).rejects.toThrow('capture failed')
  expect(readFileSync(resolve(dir,'preview.webp'))).toEqual(readFileSync(resolve(earlier,'release.webp')))
  expect(readdirSync(resolve(attempt,'failed'))).toEqual(['preview.webp'])
})
