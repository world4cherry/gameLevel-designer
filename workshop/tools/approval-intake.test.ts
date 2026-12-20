import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest'
import {cpSync,mkdirSync,mkdtempSync,rmSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {dirname,join,resolve} from 'node:path'
import * as handoff from '../workbench/catalog/handoff'
import {file,json,manifest,sha,tree} from '../workbench/catalog/manifest'
import * as approval from './approval'
import {readIntake} from './approval-intake'
import {acceptTask,bindKit,issueTask} from './handoff-register'
import {taskHash,type HandoffTask} from './handoff.ts'
import {verifyDelivery} from './production'

let root:string
beforeEach(()=>{
  root=mkdtempSync(join(tmpdir(),'交件核对-'))
  vi.useFakeTimers({toFake:['Date']})
  vi.setSystemTime(new Date('2026-12-10T00:00:00Z'))
})
afterEach(()=>{
  vi.restoreAllMocks()
  vi.useRealTimers()
  rmSync(root,{recursive:true,force:true})
})
function write(path:string,value:unknown){
  mkdirSync(dirname(path),{recursive:true})
  writeFileSync(path,typeof value==='string'?value:JSON.stringify(value))
}
function delivery(base:string,v:string){
  const dir=resolve(base,'levels/lab',v)
  cpSync(resolve('../production/levels/lab',v),dir,{recursive:true})
  write(resolve(dir,'resources.json'),verifyDelivery(dir,{draft:true}).resources)
  return verifyDelivery(dir)
}

// Stub the previously tested browser evidence audit and approved archive lookup.
// The registry, kit tree, original lab files, delivery manifests and budgets are real.
function fixture(repair=false,budget:HandoffTask['budget']={},wrongPlayer=false){
  const registry=resolve(root,'registry'),kit=resolve(root,'kit'),author=resolve(root,'author')
  const archive=resolve(root,'approved'),baseId=sha('base'),priorId=sha('prior')
  const origin={commit:'1'.repeat(40),dirty:true}
  write(resolve(kit,'public/origin.json'),origin)
  write(resolve(kit,'contracts/registry.json'),{})
  function player(name:string){
    write(resolve(kit,name,'index.html'),name)
    const m=manifest(tree(resolve(kit,name)))
    write(resolve(kit,name+'.tsv'),m.tsv)
    return m.hash
  }
  const players={release:player('dist'),observe:player('dist-test')}
  const base={source:{...origin,capabilities:sha('{}')},playerHash:players.release,observeHash:players.observe}
  if(wrongPlayer)players.observe=sha('different')
  const parent=delivery(resolve(archive,'production'),'1').info
  const prior={members:[{id:'lab',key:'lab@1',revision:1,seed:parent.seed,delivery:parent.hash}]}
  vi.spyOn(approval,'loadApproval').mockImplementation(id=>{
    if(id===priorId)return prior as approval.Approval
    if(id===baseId)return base as approval.Approval
    throw Error('unknown approval')
  })
  vi.spyOn(approval,'approvalRoot').mockReturnValue(archive)
  if(repair)cpSync(resolve(archive,'production'),resolve(kit,'parent'),{recursive:true})
  const doc=delivery(resolve(author,'data'),repair?'2':'1')
  const task:HandoffTask={
    schemaVersion:2,scope:'H10',purpose:'rehearsal',task:'lab',version:1,key:'lab@'+doc.info.revision,
    seed:doc.info.seed,session:'writer',brief:'复演',issuedAt:'2026-12-01T00:00:00Z',expiresAt:'2026-12-11T00:00:00Z',
    base:{approval:baseId,origin,players},budget,retry:null,
    plan:{negative:['idle','edge','held'],mouse:'1280x720',touch:'390x844',layouts:['360x800','430x932']},
    parent:repair?{key:'lab@1',hash:parent.hash,approval:priorId,batch:'b1',event:'return-1',instruction:'复核'}:null
  }
  write(resolve(kit,'task.json'),task)
  write(resolve(kit,'kit.json'),{schemaVersion:2,scope:'H10',role:'author',taskHash:taskHash(task),origin,players,budget})
  const {hash:kitHash,tsv}=manifest(tree(kit))
  write(resolve(kit,'public.tsv'),tsv)
  issueTask(registry,task,task.parent,repair?['lab@1']:[])
  bindKit(registry,task,kitHash)
  const attempt='1796860799000-sample',proposalHash=sha('proposal')
  write(resolve(author,'selfcheck',attempt,'result.json'),{finished:'2026-12-09T23:59:59Z'})
  const audit=(dir:string)=>({task:task.task,key:task.key,proposalHash,contentHash:doc.info.hash,attempt,
    parent:task.parent?.key??null,changes:'复演',failedChecks:[],cases:8,run:'evidence/replay-lab',proof:manifest(tree(dir)).hash})
  vi.spyOn(handoff,'auditSubmission').mockImplementation(audit)
  const record=audit(author),{proof}=record
  const inbox=resolve(registry,'h10-inbox',proof)
  cpSync(author,resolve(inbox,'author'),{recursive:true})
  write(resolve(inbox,'intake.json'),record)
  const receipt=acceptTask(registry,task,kitHash,proposalHash,proof)
  return {registry,kit,task,archive,inbox,prior,proof,receipt,baseId,read:()=>readIntake(registry,proof,kit,baseId)}
}
describe('4.4 approved intake binding',()=>{
  it('reads an expired task received on time, using only the inbox and sealed kit',()=>{
    const f=fixture()
    const before=manifest(tree(root)).hash
    vi.setSystemTime(new Date('2027-01-01T00:00:00Z'))
    const result=f.read()
    expect(result).toMatchObject({task:f.task,receivedAt:f.receipt.receivedAt,kitHash:f.receipt.kitHash,
      proposalHash:f.receipt.proposalHash,contentHash:result.doc.info.hash})
    expect(result.installation).toBe([...tree(f.kit).values()].reduce((sum,b)=>sum+b.length,0))
    expect(manifest(tree(root)).hash).toBe(before)
  })
  it('rejects a missing receipt, mismatched base, edited proof or altered kit',()=>{
    const {registry,proof,kit,baseId,inbox,read}=fixture()
    expect(()=>readIntake(registry,'../',kit,baseId)).toThrow(/identity/)
    expect(()=>readIntake(registry,sha('missing'),kit,baseId)).toThrow(/receipt/)
    expect(()=>readIntake(registry,proof,kit,sha('prior'))).toThrow(/base/)
    const path=resolve(inbox,'intake.json'),record=json(file(path))
    write(path,{...record,cases:0})
    expect(read).toThrow(/snapshot/)
    write(path,record)
    write(resolve(inbox,'author/extra.json'),{})
    expect(read).toThrow(/snapshot/)
    write(resolve(kit,'dist/index.html'),'changed')
    expect(read).toThrow(/public.tsv/)
  })
  it('checks the signed player hashes against the approved pair',()=>{
    expect(fixture(false,{},true).read).toThrow(/base/)
  })
  it('rejects an out-of-window or pre-check receipt and an unmatched proposal',()=>{
    const {registry,read}=fixture()
    const path=resolve(registry,'h10-authority/0000000003/event.json'),event=json(file(path))
    const change=(fields:object)=>write(path,{...event,receipt:{...event.receipt,...fields}})
    change({receivedAt:'2026-12-11T00:00:00.000Z'})
    expect(read).toThrow(/receipt\/time/)
    change({receivedAt:'2026-12-09T23:59:58.000Z'})
    expect(read).toThrow(/receipt\/order/)
    change({proposalHash:sha('other')})
    expect(read).toThrow(/snapshot/)
  })
  it('revalidates both parent membership and archived bytes',()=>{
    const {read,prior,archive}=fixture(true)
    expect(read().task.parent?.key).toBe('lab@1')
    const m=prior.members[0],original=m.delivery
    m.delivery=sha('other')
    expect(read).toThrow(/parent\/approval/)
    m.delivery=original
    write(resolve(archive,'production/levels/lab/1/preview.webp'),'changed')
    expect(read).toThrow()
  })
  it.each(['installation','level','collection'])('recomputes the original %s budget',kind=>{
    expect(fixture(false,{[kind]:1}).read).toThrow(/E_BUDGET/)
  })
})
