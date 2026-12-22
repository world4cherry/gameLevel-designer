import {afterEach,beforeEach,expect,it,vi} from 'vitest'
import {cpSync,mkdirSync,mkdtempDisposableSync,renameSync,writeFileSync} from 'node:fs'
import {dirname,resolve} from 'node:path'
import {tmpdir} from 'node:os'
import {digest,makeMatrix,receiptKeys,type Approval} from '../../tools/approval'
import {attachReceipt,approvedScope,chronologicalRuns} from './approved'
import {snapshot} from './snapshot'
import {file,json,manifest,sha,tree} from './manifest'
import {createCatalog} from './index'
import {createStore} from '../records/store'
import {startDesk} from '../server'
import {capabilityReferences} from '../../contracts/author'
import {options,plan} from '../../tools/replay-core'
import * as observation from '../../tools/trace-audit'

const catalog=resolve('../art-review/catalog')
const source=resolve('../production/levels/L01')
let tmp:ReturnType<typeof mkdtempDisposableSync>
beforeEach(()=>{
  tmp=mkdtempDisposableSync(resolve(tmpdir(),'desk-intake-'))
  vi.stubEnv('CATALOG',catalog)
  vi.spyOn(process,'cwd').mockReturnValue(tmp.path)
})
afterEach(()=>{vi.unstubAllEnvs();vi.restoreAllMocks();tmp.remove()})
function write(path:string,value:unknown){
  mkdirSync(dirname(resolve(path)),{recursive:true})
  writeFileSync(resolve(path),Buffer.isBuffer(value)||typeof value==='string'?value:JSON.stringify(value))
}
async function release(revision:number,level='L01'){
  const key=level+'@'+revision,path=resolve(source,'..',level,String(revision))
  cpSync(path,resolve('input/production/levels',level,String(revision)),{recursive:true})
  cpSync(resolve(source,'../../models'),resolve('input/production/models'),{recursive:true})
  const item=await snapshot('input/production/levels',level,revision)
  const {seed,id}=item.level,label=item.level.scene.title||id+' · '+revision
  const negative=json(file(resolve(path,'acceptance.json'))).cases.map((c:any)=>c.id)
  const members=[{key,seed,id,revision,label,negative,extra:[],random:false,parent:null,
    content:item.content.hash,cover:item.coverHash,delivery:item.source}]
  const matrix=makeMatrix(members)
  write('input/site/index.html','player')
  write('input/observe/index.html','observe')
  const playerHash=manifest(tree('input/site')).hash,observeHash=manifest(tree('input/observe')).hash
  for(const [name,bytes] of item.data)write('input/site/'+name,bytes)
  write('input/site/navigation.json',{schemaVersion:1,defaultKey:key,entries:[{id,revision,label}]})
  const a:Approval={schemaVersion:1,source:{commit:'base',dirty:true,lock:sha('l'),tools:sha('t'),capabilities:sha('c')},
    dataRef:'data-'+revision,defaultKey:key,previous:null,members,matrix,matrixHash:digest(matrix),rangeHash:digest(members),
    playerHash,observeHash,navigationHash:sha(file('input/site/navigation.json'))}
  write('input/approval.json',a)
  const approved=manifest(tree('input')).hash
  mkdirSync(resolve('evidence/approved'),{recursive:true})
  renameSync(resolve('input'),resolve('evidence/approved',approved))
  return {approved,archiveDir:resolve('home/archive'),runs:[],qa:[]}
}

it('已审样例不套用同修订号的三关说明，原三关说明保留',async()=>{
  const sample=await createCatalog(await release(1,'lab'))
  expect(sample.entries[0]).toMatchObject({key:'lab@1',summary:'无作者说明。'})
  const old=await createCatalog(await release(1))
  expect(old.entries[0].summary).toContain('首版三关')
})

it('orders suites by creation time and preserves the actual count of complete failed receipts',async()=>{
  const old='evidence/suite-1789000000000-old',run='suite-1790000000000-latest',latest='evidence/'+run
  expect(chronologicalRuns([latest,old])).toEqual([old,latest])
  expect(()=>chronologicalRuns([old,old+'-other'])).toThrow('E_RUN')
  const config=await release(6),c=await createCatalog(config)
  const scope=approvedScope(config,[],[],[])!,a=scope.a,approval=config.approved
  const e=c.entries[0],indexHash=sha('[]'),planHash=sha('public'),token=sha('opaque')
  write(latest+'/index.json',[])
  write('seal.json',{approval,planHash,created:'2026-01-01T00:00:00Z',privateKeys:[token]})
  const checks=receiptKeys(a).map(token=>({token,result:'通过'}))
  const receipt={qaRun:'qa',run,approval,planHash,indexHash,checks,extra:[{token,result:'通过'}]}
  e.author.push({run,proof:indexHash,expected:13,actual:13,result:'通过',summary:'mock'})
  const verify=()=>{
    write('qa.json',receipt)
    attachReceipt(scope,[e],latest,'seal.json','qa.json')
    return e.independent.at(-1)!
  }
  checks[0].result='失败'
  expect(verify()).toMatchObject({actual:13,expected:13,result:'失败'})
  expect(e.qaRun).toBe('qa')
  checks[0].result='通过'
  receipt.extra[0].result='失败'
  expect(verify()).toMatchObject({result:'失败',actual:13,extras:[{actual:1}]})
  checks.pop()
  expect(verify()).toMatchObject({result:'阻塞',actual:0})
  expect(e.qaRun).toBeUndefined()
})

it('compares old approval bytes and decisions without adding the old level to the live site',{timeout:60_000},async()=>{
  const old=await release(4),current=await release(6)
  const home=resolve('home')
  const open=async(config:typeof old)=>createStore({...await createCatalog(config),root:home,mode:'演练',canShare:false})
  const first=await open(old),row=first.item('L01@4')
  await first.decide({key:row.key,batch:row.batch,proof:row.proof,action:'退回',operator:'测试',requestId:'old',
    expectedSeq:0,steps:'操作',expected:'预期',actual:'实测',owner:'开发',retest:'本关',evidence:'图',comment:'退回',viewport:'390x844'})
  const batch=(await open(current)).item('L01@6').batch
  write('dist-desk/index.html','desk')
  const desk=await startDesk({...current,compare:old.approved,mode:'演练',port:0,home})
  try{
    const [item]=desk.db.state().entries
    expect(item).toMatchObject({batch,status:'待验收',comparison:{key:row.key,reviews:[{action:'退回',batch:row.batch}]}})
    expect((await desk.db.checkedExport(row.key,row.batch)).record.key).toBe(row.key)
    expect(desk.c.entries.map(e=>e.key)).toEqual(['L01@6'])
    expect(desk.c.diff(row.key,item.key).some(v=>v.kind==='修改')).toBe(true)
    expect((await fetch(desk.origin+'/levels/L01/4/level.json')).status).toBe(404)
    const older=await fetch(desk.origin+'/api/compare?key=L01@6',{redirect:'manual'})
    const url=new URL(older.headers.get('location')!)
    expect(url.origin).not.toBe(desk.origin)
    expect((await (await fetch(url.origin+'/navigation.json')).json()).defaultKey).toBe(row.key)
    expect((await (await fetch(desk.origin+'/navigation.json')).json()).defaultKey).toBe(item.key)
  }finally{desk.close()}
})

it('binds a relocated kit proposal without giving self-check credit to integration or QA',{timeout:60_000},async()=>{
  // Exercise the envelope and recomputation with minimal sample frames. The
  // screenshot and simulated-world schema have their own observation tests.
  vi.spyOn(observation,'checkObservation').mockImplementation(()=>{})
  const cfg=await release(6),scope=approvedScope(cfg,[],[],[])!,a=scope.a
  cpSync(resolve(source,'../../models'),resolve('input/production/models'),{recursive:true})
  const item=await snapshot(resolve(source,'..'),'L01',6)
  const {id,revision,seed}=item.level,key=id+'@'+revision,kitHash=sha('mock-kit')
  const path='data/levels/L01/6',attempt='selfcheck/1790000000000-check',cover='selfcheck/1789999999999-cover'
  const author=resolve('received'),dir='evidence/replay-fixture'
  const put=(p:string,value:unknown)=>write(resolve(author,p),value)
  cpSync(resolve(source,'6'),resolve(author,path),{recursive:true})
  for(const [name,b] of item.data)if(name.startsWith('models/'))put('data/'+name,b)
  const data=tree(resolve(author,path))
  const files=[...data.keys()].sort().map(name=>({name,bytes:data.get(name)!.length,sha256:sha(data.get(name)!)}))
  const capture={kitHash,hash:item.source,attempt:'/operator/'+cover}
  put('selfcheck/'+key+'.capture.json',capture)
  put(cover+'/command.json',{op:'cover',args:[key]})
  put(cover+'/result.json',{exitCode:0,kitHash})
  put(cover+'/release.webp',item.cover)
  const content=new Map(item.data)
  for(const name of ['acceptance.json','solution.json'])content.set('levels/L01/6/'+name,data.get(name)!)
  for(const [name,b] of content)put(dir+'/'+name,b)
  const contentHash=manifest(content).hash,buildHash=a.observeHash
  put(dir+'/build.tsv',manifest(tree(resolve(scope.root,'observe'))).tsv)
  put(dir+'/content-0.tsv',manifest(content).tsv)
  const levels='/operator/data/levels',commit=a.source.commit
  const command=['--id',id,'--revision','6','--levels',levels,'--mode','both','--case','all','--viewport','390x844']
  const suite=plan(item,options(command),item.level,json(data.get('solution.json')!),json(data.get('acceptance.json')!))
  const cases=[]
  for(const mode of ['mouse','touch'])for(const trial of suite.trials){
    const stem:string=dir+'/case-'+(cases.length+1),kind=trial.kind,caseId=trial.id,result='通过'
    const {raw,settlements}=trial.expected
    const input=[{type:'pointerdown',hitId:'mug',tick:0}]
    const objects=[{id:'mug',position:[-2.85],locked:Boolean(raw['objects/mug/locked']),dragging:true},
      {id:'pen-plum',locked:true},{id:'book-green',position:[0,0,-0.87]},{id:'book-blue',position:[0,0,-2]}]
    const frames=[{tick:0,events:0},{tick:1,events:settlements,objects,inputs:[{id:'mug',type:'grab'}]}]
    put(stem+'.frames.json',{frames,seed,tick:1,input,dispatch:[],errors:[]})
    put(stem+'.png','fixture')
    put(stem+'.json',{result,levelId:id,revision,seed,caseId,commit,buildHash,device:'Edge 390x844 '+mode,
      failures:[],input:[],expected:{...trial.expected,timeoutMs:trial.timeoutMs,observeMs:trial.observeMs},
      actual:{kind,contentHash,observedSeed:seed,samples:input,tick:1,raw,settlements,firstSettlementTick:settlements?1:null},
      evidence:[stem+'.frames.json',dir+'/content-0.tsv',dir+'/build.tsv',stem+'.png']})
    cases.push({path:stem+'.json',id,revision,seed,mode,caseId,kind,result})
  }
  const summary=dir+'/summary.json'
  put(summary,{cases,buildHash,commit,dirty:true,errors:[],levels,command})
  const p={role:'author',scope:'E03',schemaVersion:1,task:'test',key,path,seed,parent:null,files,hash:item.source,
    origin:{commit,dirty:true},capabilities:capabilityReferences(item.level),assets:json(data.get('resources.json')!).externalAssets,
    players:{release:a.playerHash,observe:buildHash},kitHash,capture,selfcheck:{path:summary,sha256:sha(file(resolve(author,summary))),
      cases:cases.map(c=>[c.mode,c.kind,c.caseId].join('/')).sort()}}
  put(attempt+'/replay.json',{exitCode:0,stdout:dir+'\n'})
  put(attempt+'/command.json',{op:'check',args:[key,p.task]})
  function save(){
    put(attempt+'/proposal.json',p)
    put(attempt+'/result.json',{exitCode:0,kitHash,stdout:JSON.stringify(p)})
  }
  save()
  const c=await createCatalog({...cfg,author})
  expect(c.entries[0]).toMatchObject({selfchecks:[{result:'通过',actual:8,expected:8}],author:[],independent:[{result:'阻塞'}]})
  const store=(data:typeof c)=>createStore({...data,root:resolve('home'),mode:'演练',canShare:false})
  const batch=store(c).item(key).batch
  expect(store(await createCatalog(cfg)).item(key).batch).not.toBe(batch)
  expect(store(await createCatalog({...cfg,author})).item(key).batch).toBe(batch)
  p.players.release=sha('wrong')
  save()
  await expect(createCatalog({...cfg,author})).rejects.toThrow('players')
  p.players.release=a.playerHash
  save()
  put(dir+'/case-1.frames.json',{errors:['missing']})
  await expect(c.verify(key,true)).rejects.toThrow('原始证据')
  await expect(createCatalog({...cfg,author})).rejects.toThrow('轨迹')
})
