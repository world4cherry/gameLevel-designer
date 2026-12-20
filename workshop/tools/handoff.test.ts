import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest'
import {copyFileSync,mkdirSync,mkdtempSync,readFileSync,readdirSync,rmSync,writeFileSync} from 'node:fs'
import {join,resolve} from 'node:path'
import {tmpdir} from 'node:os'
import {verifyDelivery} from './production'
import {acceptTask,authorizeTask,bindKit,issueTask,rejectTask,revokeTask} from './handoff-register'
import {handoffContent,plannedCases,readActiveTask,readProposal,readTask,taskHash,verifyParent,type HandoffTask,type ParentProof} from './handoff.ts'

const digest=(n:number)=>String(n).repeat(64)
const kit=digest(4),refusal=digest(5)
const parent:ParentProof={key:'lab@1',hash:digest(6),approval:digest(7),batch:'b1',event:'return-1',instruction:'复核交付'}
const newTask=():HandoffTask=>({
  schemaVersion:2,scope:'H10',purpose:'rehearsal',task:'demo',version:1,key:'lab@1',seed:42,session:'writer-1',
  issuedAt:'2026-12-01T08:00:00+08:00',expiresAt:'2027-01-01T00:00:00Z',brief:'复演既有几何样例',
  base:{approval:digest(1),origin:{commit:'a'.repeat(40),dirty:true},players:{release:digest(2),observe:digest(3)}},
  parent:null,budget:{},plan:{negative:['idle','edge','held'],mouse:'1280x720',touch:'390x844',
    layouts:['360x800','430x932']},retry:null
})
let root:string
beforeEach(()=>{
  vi.useFakeTimers({toFake:['Date']})
  vi.setSystemTime(new Date('2026-12-10T00:00:00Z'))
  root=mkdtempSync(join(tmpdir(),'工坊 交接-'))
})
afterEach(()=>{vi.useRealTimers();rmSync(root,{recursive:true,force:true})})

describe('H10.1 task authority',()=>{
  it('blocks unknown scope, version, authority or plan and accepts the canonical task',()=>{
    const t=newTask()
    expect(readActiveTask(t)).toEqual(t)
    const {seed,...fields}=t
    expect(taskHash({seed,...fields})).toBe(taskHash(t))
    for(const override of [
      {schemaVersion:1,scope:'E03'},{schemaVersion:3},{purpose:'release'},{signed:true},
      {key:'lab@0'},{key:'../lab@1'},{key:'lab@2147483648'},{seed:-1},{issuedAt:'2026-02-29T00:00:00Z'},
      {expiresAt:'2027-01-01T00:00:00'},{expiresAt:t.issuedAt},{base:{...t.base,approval:'guess'}},
      {budget:{unknown:42}},{budget:{level:-1}},{plan:{...t.plan,negative:[]}},
      {plan:{...t.plan,negative:['idle','idle']}},{plan:{...t.plan,mouse:'390x844'}}
    ])expect(()=>readTask({...t,...override})).toThrow()
  })
  it('requires an issued, bound, active and unchanged task before intake',()=>{
    const t=newTask()
    expect(()=>authorizeTask(root,t)).toThrow(/register/)
    issueTask(root,t)
    expect(()=>authorizeTask(root,{...t,brief:'换题'})).toThrow(/unissued/)
    expect(()=>authorizeTask(root,t,kit)).toThrow(/kit/)
    bindKit(root,t,kit)
    expect(authorizeTask(root,t,kit)).toBe(taskHash(t))
    expect(()=>bindKit(root,t,digest(3))).toThrow(/conflict/)
    revokeTask(root,t)
    expect(()=>authorizeTask(root,t,kit)).toThrow(/inactive/)
    const next={...t,key:'lab@2',version:2}
    issueTask(root,next)
    vi.setSystemTime(new Date(next.expiresAt))
    expect(()=>authorizeTask(root,next)).toThrow(/inactive/)
    expect(()=>readActiveTask(next)).toThrow(/inactive/)
    expect(readTask(next)).toEqual(next)
  })
  it('refuses malformed historical keys and case aliases',()=>{
    const t=newTask()
    for(const history of [['LAB@1'],['lab@1'],['other'],['a@1','A@2'],['x@0001']])
      expect(()=>issueTask(root,t,null,history)).toThrow()
  })
  it('detects a broken event chain',()=>{
    const t=newTask()
    issueTask(root,t)
    bindKit(root,t,kit)
    const event=join(root,'h10-authority','0000000001','event.json')
    writeFileSync(event,readFileSync(event,'utf8')+' ')
    expect(()=>authorizeTask(root,t,kit)).toThrow(/chain/)
  })
})

describe('H10.3 revision chain',()=>{
  it.each([null,parent])('resubmits against the same reviewed parent after a technical refusal (%j)',p=>{
    const t={...newTask(),parent:p,key:p?'lab@2':'lab@1'}
    const history=p?[p.key]:[]
    issueTask(root,t,p,history)
    bindKit(root,t,kit)
    rejectTask(root,t,refusal)
    expect(()=>authorizeTask(root,t)).toThrow(/inactive/)
    const retry={key:t.key,taskHash:taskHash(t),refusal}
    const next={...t,version:2,key:'lab@3',retry}
    expect(()=>issueTask(root,{...next,task:'other'},p,history)).toThrow()
    expect(()=>issueTask(root,{...next,retry:null},p,history)).toThrow()
    expect(()=>issueTask(root,{...next,retry:{...retry,refusal:digest(1)}},p,history)).toThrow()
    issueTask(root,next,p,history)
    bindKit(root,next,kit)
    const receipt=acceptTask(root,next,kit,digest(1))
    expect(acceptTask(root,next,kit,digest(1))).toEqual(receipt)
    expect(()=>acceptTask(root,next,kit,digest(2))).toThrow(/conflict/)
    expect(()=>rejectTask(root,next,refusal)).toThrow()
  })
  it('checks the reviewed parent, prior decision and stale sibling conflicts',()=>{
    const t={...newTask(),parent,key:'lab@2'}
    expect(()=>issueTask(root,t)).toThrow(/not-authorized/)
    expect(()=>issueTask(root,t,{...parent,batch:'b2'},['lab@1'])).toThrow()
    expect(()=>issueTask(root,t,parent,[])).toThrow(/history/)
    expect(()=>issueTask(root,t,parent,['lab@1','lab@2'])).toThrow()
    for(const key of ['demo@1','lab@2','lab@3'])expect(()=>readTask({...t,parent:{...parent,key}})).toThrow()
    issueTask(root,t,parent,['lab@1'])
    const sibling={...t,task:'sibling',key:'lab@3'}
    expect(()=>issueTask(root,sibling,parent,['lab@1'])).toThrow(/active/)
    bindKit(root,t,kit)
    acceptTask(root,t,kit,digest(2))
    expect(()=>issueTask(root,sibling,parent,['lab@1'])).toThrow(/stale/)
    const current={...parent,key:t.key}
    issueTask(root,{...sibling,parent:current},current)
  })
})

// Copy existing data to disposable roots only. Simulate a revision by changing
// version fields, never the level's design or its authored expectations.
function fixture(base:string,id:string,revision=1){
  const source=resolve('../production/levels',id,'1')
  const dir=join(root,base,'levels',id,String(revision))
  mkdirSync(dir,{recursive:true})
  for(const name of readdirSync(source)){
    const file=join(source,name),target=join(dir,name)
    if(revision!==1&&name.endsWith('.json')){
      const data=JSON.parse(readFileSync(file,'utf8'))
      data.revision=revision
      writeFileSync(target,JSON.stringify(data))
    }else copyFileSync(file,target)
  }
  if(id==='gallery'){
    const models=join(root,base,'models')
    mkdirSync(models)
    for(const asset of JSON.parse(readFileSync(join(dir,'art.json'),'utf8')).assets)
      copyFileSync(resolve('../production/models',asset.sha256+'.glb'),join(models,asset.sha256+'.glb'))
  }
  writeFileSync(join(dir,'resources.json'),JSON.stringify(verifyDelivery(dir,{draft:true}).resources))
  return dir
}

describe('H10.3/H10.4 independent reconstruction',()=>{
  it('refuses a named negative test changed to expect a win despite a fresh file manifest',()=>{
    const dir=fixture('rewritten','lab')
    const acceptance=join(dir,'acceptance.json'),resources=join(dir,'resources.json')
    const doc=JSON.parse(readFileSync(acceptance,'utf8'))
    doc.cases[0].expected.settlements=1
    writeFileSync(acceptance,JSON.stringify(doc))
    rmSync(resources)
    writeFileSync(resources,JSON.stringify(verifyDelivery(dir,{draft:true}).resources))
    expect(verifyDelivery(dir).info.id).toBe('lab')
    expect(()=>handoffContent(newTask(),dir)).toThrow(/delivery\/negative/)
  })
  it('recomputes parent hashes and file-level changes without accepting removed fields or an untrusted plan',()=>{
    const old=fixture('parent','lab'),dir=fixture('author','lab',2),copy=fixture('intake','lab',2)
    const hash=verifyDelivery(old).info.hash
    const t={...newTask(),parent:{...parent,hash},key:'lab@2'}
    expect(()=>verifyParent(t)).toThrow(/missing/)
    expect(()=>verifyParent(newTask(),old)).toThrow(/unexpected/)
    expect(()=>verifyParent({...t,parent},old)).toThrow(/hash/)
    const content=handoffContent(t,dir,old)
    expect(content).toEqual(handoffContent(t,copy,old))
    expect(content.diff.find(f=>f.name==='level.json')?.fields).toEqual(['/revision'])
    expect(verifyDelivery(old).info.hash).toBe(hash)
    expect(()=>handoffContent({...t,plan:{...t.plan,negative:['fake']}},dir,old)).toThrow(/negative/)
    const proposal={schemaVersion:2,role:'author',scope:'H10',task:t.task,version:t.version,
      taskHash:taskHash(t),kitHash:kit,attempt:'check-1',key:t.key,parent:t.parent,seed:t.seed,
      base:t.base,budget:t.budget,changes:'更新修订号',cost:'未知',content,
      capture:{attempt:'cover-1',hash:content.hash,kitHash:kit},
      selfcheck:{path:'evidence/replay-1/summary.json',sha256:digest(9),cases:plannedCases(t)}}
    const check=(patch:object)=>readProposal(JSON.parse(JSON.stringify({...proposal,...patch})),t,kit,content)
    expect(check({})).toEqual(proposal)
    for(const patch of [{role:'qa'},{approval:t.base.approval},{schemaVersion:1,scope:'E03'},{parent:null},
      {attempt:'../check'},{taskHash:kit},{capture:{...proposal.capture,hash}},
      {selfcheck:{...proposal.selfcheck,path:'/external/report.json'}},{selfcheck:{...proposal.selfcheck,cases:[]}},
      {content:{...content,diff:content.diff.slice(1)}}])expect(()=>check(patch)).toThrow()
  })
  it('validates an external model in each root and rejects mismatched bytes',()=>{
    const first=fixture('author','gallery'),second=fixture('receiver','gallery')
    const t={...newTask(),key:'gallery@1',plan:{...newTask().plan,negative:['held']}}
    const content=handoffContent(t,first)
    expect(handoffContent(t,second)).toEqual(content)
    expect(content.models.length).toBeGreaterThan(0)
    writeFileSync(resolve(second,'../../../models',content.models[0]),'changed')
    expect(()=>handoffContent(t,second)).toThrow(/E_HASH/)
  })
})
