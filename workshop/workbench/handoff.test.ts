import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest'
import {mkdirSync,mkdtempSync,readFileSync,readdirSync,renameSync,rmSync,writeFileSync} from 'node:fs'
import {resolve} from 'node:path'
import {tmpdir} from 'node:os'
import {issueTask,authorizeTask,bindKit,rejectTask,revokeTask} from '../tools/handoff-register'
import * as cli from '../tools/handoff-cli'
import {taskHash,type HandoffTask} from '../tools/handoff.ts'
import {checkAttempt,priorFailures} from './catalog/handoff'
import {file,manifest,sha,tree} from './catalog/manifest'
import {copyAuthor,listIntake,publishCopy,receive,renderIntake} from './handoff'

let home:string,source:string,registry:string,inbox:string
const kit='a'.repeat(64),attempt='1797767062614-sample'
function record(bytes:Map<string,Buffer>,name:string,exitCode?:number,op='check'){
  const folder='selfcheck/'+name+'/',ms=Number(name.slice(0,13))
  bytes.set(folder+'command.json',Buffer.from(JSON.stringify({op,issued:kit,started:new Date(ms)})))
  if(exitCode!==undefined)
    bytes.set(folder+'result.json',Buffer.from(JSON.stringify({exitCode,finished:new Date(ms+500)})))
}
const task:HandoffTask={schemaVersion:2,scope:'H10',purpose:'rehearsal',task:'trial',version:1,key:'lab@1',seed:42,
  session:'my-session',issuedAt:'2020-01-01T00:00:00Z',expiresAt:'2100-01-01T00:00:00Z',brief:'已有材料演练',
  base:{approval:'b'.repeat(64),origin:{commit:'c'.repeat(40),dirty:true},
    players:{release:'d'.repeat(64),observe:'e'.repeat(64)}},parent:null,retry:null,budget:{},
  plan:{mouse:'1280x720',touch:'390x844',negative:['idle'],layouts:['360x800','430x932']}}
beforeEach(()=>{
  home=mkdtempSync(resolve(tmpdir(),'H10 接收-'))
  source=resolve(home,'作者')
  registry=resolve(home,'集成')
  inbox=resolve(registry,'h10-inbox')
  mkdirSync(inbox,{recursive:true})
  mkdirSync(resolve(source,'selfcheck',attempt),{recursive:true})
  issueTask(registry,task)
  bindKit(registry,task,kit)
})
afterEach(()=>rmSync(home,{recursive:true,force:true}))

describe('H10.3 接收参数与技术拒收',()=>{
  afterEach(()=>{vi.restoreAllMocks()})
  function setup(){
    // Only the live build is stubbed. Use a separately issued and bound kit,
    // the real receive path, and the on-disk registry for each assertion.
    vi.spyOn(cli,'requireLive').mockImplementation(()=>{})
    const root=resolve(home,'接收'),pack=resolve(home,'发包'),path=resolve(pack,'task.json')
    mkdirSync(pack)
    writeFileSync(path,JSON.stringify(task))
    writeFileSync(resolve(pack,'kit.json'),JSON.stringify({taskHash:taskHash(task),schemaVersion:2,
      role:'author',scope:task.scope,origin:task.base.origin,players:task.base.players,budget:task.budget}))
    const {tsv,hash}=manifest(tree(pack))
    writeFileSync(resolve(pack,'public.tsv'),tsv)
    issueTask(root,task)
    bindKit(root,task,hash)
    const data=resolve(source,'selfcheck',attempt)
    const proposal={task:task.task,version:task.version,key:task.key,parent:task.parent,
      taskHash:taskHash(task),kitHash:hash,attempt}
    const command={op:'check',issued:hash,args:[task.key,task.task]}
    writeFileSync(resolve(data,'proposal.json'),JSON.stringify(proposal))
    writeFileSync(resolve(data,'command.json'),JSON.stringify(command))
    return {root,pack,path,data,proposal,command,hash}
  }
  it.each(['parent','attempt','task','command'])('误传 %s 仅留诊断，不能拒收或改变授权',field=>{
    const {root,pack,path,data,proposal,command,hash}=setup()
    const authority=resolve(root,'h10-authority'),before=manifest(tree(authority)).hash
    if(field==='task')writeFileSync(resolve(data,'proposal.json'),JSON.stringify({...proposal,task:'other'}))
    if(field==='command')writeFileSync(resolve(data,'command.json'),JSON.stringify({...command,issued:kit}))
    const selected=field==='attempt'?'1797767062614-absent':attempt
    const parent=field==='parent'?resolve('../production/levels/lab/1'):undefined
    const reason=field==='parent'?'/parent/unexpected':'/selection/'+(field==='task'?'proposal':field)
    expect(()=>receive(root,path,pack,source,selected,parent)).toThrow(reason)
    const {issues,entries}=listIntake(root)
    expect(entries).toEqual([])
    expect(issues).toHaveLength(1)
    expect(issues[0].proof).toBeUndefined()
    const bytes=file(resolve(root,'h10-issues',issues[0].issue,'issue.json'))
    expect(()=>rejectTask(root,task,sha(bytes))).toThrow(/failure\/evidence/)
    expect(authorizeTask(root,task,hash)).toBe(taskHash(task))
    expect(manifest(tree(authority)).hash).toEqual(before)
  })
  it('交件归属已核对后缺少交付内容，原始诊断可以登记技术拒收',()=>{
    const {root,pack,path,hash}=setup()
    expect(()=>receive(root,path,pack,source,attempt)).toThrow()
    const {issues}=listIntake(root)
    expect(issues).toHaveLength(1)
    expect(issues[0].kitHash).toBe(hash)
    expect(issues[0].proof).toBe(manifest(tree(source)).hash)
    const bytes=file(resolve(root,'h10-issues',issues[0].issue,'issue.json'))
    expect(rejectTask(root,task,sha(bytes))).toBe(taskHash(task))
    expect(()=>authorizeTask(root,task,hash)).toThrow(/inactive/)
  })
})

// Test only the publish/recovery boundary with a synthetic audit object.
// Production intake first performs the full independent replay audit.
function ready(changes='安全显示 <script>alert(0)</script>'){
  const stage=mkdtempSync(resolve(inbox,'.pending-')),copy=resolve(stage,'author')
  const proposal={taskHash:taskHash(task),kitHash:kit,attempt,key:task.key,changes,task:task.task,
    content:{hash:'f'.repeat(64)},selfcheck:{path:'evidence/replay-1/summary.json',cases:['a','b']}}
  const path=resolve(source,'selfcheck',attempt,'proposal.json')
  writeFileSync(path,JSON.stringify(proposal))
  const commands=new Map<string,Buffer>()
  record(commands,attempt,0)
  for(const [name,b] of commands)writeFileSync(resolve(source,name),b)
  const proof=copyAuthor(source,copy)
  const audit={key:task.key,task:task.task,changes,contentHash:proposal.content.hash,attempt,proof,
    proposalHash:sha(file(path)),failedChecks:[],run:'evidence/replay-1',parent:null,cases:2}
  return {stage,copy,audit,path}
}
describe('H10.4 目录、尝试与副本边界',()=>{
  it('拒绝越界标识、目录重叠、脚本和跨目录材料',()=>{
    expect(()=>checkAttempt('../selfcheck')).toThrow(/attempt/)
    expect(()=>copyAuthor(source,resolve(source,'sub'))).toThrow(/重叠/)
    writeFileSync(resolve(source,'selfcheck','run.js'),'x')
    expect(()=>copyAuthor(source,resolve(home,'bad'))).toThrow(/路径/)
    const extra=resolve(home,'mix')
    mkdirSync(extra)
    writeFileSync(resolve(extra,'external.json'),'{}')
    expect(()=>copyAuthor(extra,resolve(home,'foreign'))).toThrow(/路径/)
  })
  it('保留首次作者全检失败并拒绝混包',()=>{
    const map=new Map<string,Buffer>(),earlier='1797767060614-failed'
    record(map,earlier,1)
    record(map,attempt,0)
    record(map,'1797767064614-latest',0,'usage')
    expect(priorFailures(map,kit,attempt)).toEqual([earlier])
    expect(()=>priorFailures(map,'b'.repeat(64),attempt)).toThrow(/跨包/)
  })
  it.each([undefined,1,0])('有较新的全检（退出码 %s）时旧成功提案失效',code=>{
    const map=new Map<string,Buffer>()
    record(map,attempt,0)
    record(map,'1797767064614-latest',code)
    expect(()=>priorFailures(map,kit,attempt)).toThrow(/更新或并发/)
  })
})
describe('H10.8 只读待集成队列',()=>{
  it('并行准备的同件只登记一次，变更后不能复用旧受理键',()=>{
    const a=ready(),b=ready()
    const receipt=publishCopy(registry,a.stage,task,kit,a.audit)
    expect(publishCopy(registry,b.stage,task,kit,b.audit)).toEqual(receipt)
    const rival=ready('different')
    expect(()=>publishCopy(registry,rival.stage,task,kit,rival.audit)).toThrow(/conflict/)
    const view=listIntake(registry)
    expect(view.entries).toHaveLength(1)
    expect(view.entries[0].status).toBe('待集成')
    const html=renderIntake(view)
    expect(html).toContain('&lt;script&gt;')
    expect(html).not.toMatch(/<script|<form|<button|file:\/\//i)
    expect(manifest(tree(resolve(registry,receipt.snapshot))).hash).toBe(a.audit.proof)
  })
  it('中断副本未取得受理凭据时不可见，重验后方可登记，副本变更立即阻断',()=>{
    const {stage,audit}=ready()
    const published=resolve(inbox,audit.proof)
    writeFileSync(resolve(stage,'intake.json'),JSON.stringify(audit))
    renameSync(stage,published)
    expect(listIntake(registry).entries).toEqual([])
    publishCopy(registry,published,task,kit,audit)
    expect(listIntake(registry).entries.length).toBe(1)
    const path=resolve(published,'author/selfcheck',attempt,'proposal.json')
    writeFileSync(path,readFileSync(path,'utf8')+' ')
    expect(()=>listIntake(registry)).toThrow(/已变化/)
  })
  it('准备后撤销任务不会把未受理的副本误记为待验',()=>{
    const {stage,audit}=ready()
    revokeTask(registry,task)
    expect(()=>publishCopy(registry,stage,task,kit,audit)).toThrow(/inactive/)
    expect(listIntake(registry).entries.length).toBe(0)
    expect(readdirSync(inbox)).toContain(audit.proof)
  })
})
