// Protocol-only synthetic fixtures. Real trace and PNG validation is tested separately.
vi.mock('../../tools/trace-audit',()=>({checkObservation:vi.fn()}))
import {afterEach,beforeEach,expect,it,vi} from 'vitest'
import {cpSync,mkdirSync,mkdtempDisposableSync,renameSync,writeFileSync} from 'node:fs'
import {basename,dirname,resolve} from 'node:path'
import {tmpdir} from 'node:os'
import {jobStamp,digest,makeMatrix,receiptKeys,runBinding,type Approval} from '../../tools/approval'
import {checkScope,schedule} from '../../tools/runs'
import {snapshot} from './snapshot'
import {file,json,manifest,sha,tree} from './manifest'
import {createCatalog} from './index'
import {startDesk} from '../server'
import {shareHost} from '../share/host'
import {createStore} from '../records/store'

const catalog=resolve('../art-review/catalog')
const source=resolve('../production/levels/L01/6')
const run='evidence/suite-fixture',key='L01@6',groupDir='levels/L01/6/'
let tmp:ReturnType<typeof mkdtempDisposableSync>
beforeEach(()=>{
  tmp=mkdtempDisposableSync(resolve(tmpdir(),'approved-desk-'))
  // All relative reads (including the tools' approvalRoot) resolve to this copy.
  vi.stubEnv('CATALOG',catalog)
  vi.spyOn(process,'cwd').mockReturnValue(tmp.path)
})
afterEach(()=>{vi.unstubAllEnvs();vi.restoreAllMocks();tmp.remove()})
function write(path:string,value:unknown){
  mkdirSync(dirname(resolve(path)),{recursive:true})
  writeFileSync(resolve(path),Buffer.isBuffer(value)||typeof value==='string'?value:JSON.stringify(value))
}
const hash=(path:string)=>sha(file(path))
const success=(token:string)=>({token,result:'通过'})
async function fixture(){
  write('dist-desk/index.html','desk')
  cpSync(source,resolve('input/production',groupDir),{recursive:true})
  cpSync(resolve(source,'../../../models'),resolve('input/production/models'),{recursive:true})
  const item=await snapshot('input/production/levels','L01',6)
  const {seed,id,revision}=item.level,label=item.level.scene.title||id+' · '+revision
  const [first,...extra]=json(file(source+'/acceptance.json')).cases.map((c:any)=>c.id)
  const members=[{key,seed,id,revision,label,negative:[first],extra,random:false,parent:null,
    content:item.content.hash,cover:item.coverHash,delivery:item.source}]
  const matrix=makeMatrix(members)
  for(const dir of ['site','observe']){
    write('input/'+dir+'/index.html','<script src="/assets/index-'+dir+'.js"></script>')
    write('input/'+dir+'/assets/index-'+dir+'.js','canvas.dataset.ready; fetch("/level.json")')
  }
  const playerHash=manifest(tree('input/site')).hash,observe=manifest(tree('input/observe'))
  for(const [name,bytes] of item.data)write('input/site/'+name,bytes)
  write('input/site/navigation.json',{schemaVersion:1,defaultKey:key,entries:[{id,revision,label}]})
  const a:Approval={schemaVersion:1,source:{commit:'base',dirty:true,lock:sha('l'),tools:sha('t'),capabilities:sha('c')},
    dataRef:'data-v1',defaultKey:key,previous:null,members,matrix,matrixHash:digest(matrix),rangeHash:digest(members),
    playerHash,observeHash:observe.hash,navigationHash:hash('input/site/navigation.json')}
  write('input/approval.json',a)
  const approved=manifest(tree('input')).hash,root='evidence/approved/'+approved
  mkdirSync(resolve('evidence/approved'),{recursive:true})
  renameSync(resolve('input'),resolve(root))
  const args=['--all','--approved',approved],command=['test',...args]
  const {jobs,scope}=schedule(args,'')
  const inputs=await checkScope(scope,jobs)
  const plan={jobs,scope,command,inputs,approval:runBinding(approved,a,basename(run))}
  write(run+'/plan.json',plan)
  const groups=[],cases=[]
  for(const [i,job] of jobs.entries()){
    const p='evidence/replay-fixture-'+i,group=job.group
    const doc=group==='negative'?'acceptance.json':'solution.json'
    const content=manifest(new Map([...item.data,[groupDir+doc,file(source+'/'+doc)]]))
    for(const [name,bytes] of item.data)write(p+'/'+name,bytes)
    write(p+'/'+groupDir+doc,file(source+'/'+doc))
    write(p+'/content-0.tsv',content.tsv)
    write(p+'/build.tsv',observe.tsv)
    const stamp=jobStamp(basename(run),i+1,job)
    const rows=[],buildHash=a.observeHash,{commit,dirty}=a.source
    for(const [j,t] of matrix.filter(t=>t.group===group).entries()){
      const prefix=p+'/case-'+(j+1),evidence=[prefix+'.png',prefix+'.frames.json']
      const row={execution:stamp+'/'+j,id,revision,seed,caseId:t.caseId,kind:t.kind,mode:t.mode,path:prefix+'.json',result:'通过'}
      const device='Edge '+t.viewport+' '+t.mode,settlements=Number(t.kind==='solution')
      const firstSettlementTick=settlements?1:null
      write(row.path,{...row,levelId:id,buildHash,commit,expected:{settlements},device,evidence,
        actual:{contentHash:content.hash,kind:t.kind,observedSeed:seed,firstSettlementTick,settlements}})
      write(evidence[0],Buffer.from('89504e470d0a1a0a','hex'))
      write(evidence[1],{execution:row.execution})
      rows.push(row)
      cases.push({...row,group,device,commit,dirty,build:buildHash,content:content.hash,tick:firstSettlementTick,evidence,firstFailure:null})
    }
    write(p+'/summary.json',{job:stamp,command:job.args,errors:[],cases:rows,buildHash,commit,dirty})
    const files=manifest(tree(p))
    write(run+'/'+(i+1)+'.tsv',files.tsv)
    groups.push({id,rev:String(revision),group,path:p,count:rows.length,tree:files.hash,digest:hash(p+'/summary.json'),
      exit:0,failed:[],errors:[]})
  }
  write(run+'/index.json',groups)
  write(run+'/run.tsv',hash(run+'/plan.json')+'\t'+hash(run+'/index.json')+'\n')
  write(run+'/report.json',{command,scope,cases,groups,result:'通过',errors:[]})
  const planHash=sha('mock'),privateKeys=[sha('opaque')]
  write('seal.json',{approval:approved,planHash,privateKeys,created:'2026-01-01T00:00:00Z'})
  const receipt={qaRun:'mock-qa',approval:approved,planHash,run:basename(run),indexHash:hash(run+'/index.json'),
    checks:receiptKeys(a).map(success),extra:privateKeys.map(success)}
  write('receipt.json',receipt)
  const opts={approved,archiveDir:resolve('home/archive'),runs:[run],qa:['receipt.json'],seal:'seal.json'}
  return {opts,root,receipt,plan}
}

it('checks the approved matrix and opaque seal, blocking old summaries, missing or repeated keys and wrong runs',{timeout:60_000},async()=>{
  const {opts,receipt,plan}=await fixture()
  const load=async()=>(await createCatalog(opts)).entries[0]
  const c=await createCatalog(opts),e=c.entries[0]
  expect(c.entries.map(x=>x.key)).toEqual([key])
  expect(e.author[0]).toMatchObject({result:'通过',expected:13,actual:13,extras:[{actual:4}]})
  expect(e.independent[0]).toMatchObject({result:'通过',expected:9,actual:9,extras:[{actual:1}]})
  expect(e.submission).toMatchObject({source:'base',dataRef:'data-v1'})
  expect((await createCatalog({...opts,seal:undefined})).entries[0].independent[0].result).toBe('阻塞')
  for(const variation of [[e.author[0]],{...receipt,extra:[]},{...receipt,checks:receipt.checks.slice(1)},
    {...receipt,run:'another'},{...receipt,checks:receipt.checks.map(()=>receipt.checks[0])}]){
    write('receipt.json',variation)
    expect((await load()).independent[0].result).toBe('阻塞')
  }
  await expect(c.verify(key,true)).rejects.toThrow('回执')
  write('receipt.json',receipt)
  for(const variation of [{...plan,jobs:plan.jobs.slice(0,-1)},{...plan,jobs:[]},
    {...plan,approval:{...plan.approval,observe:sha('other')}},{...plan,command:['test','--all']}]){
    write(run+'/plan.json',variation)
    write(run+'/run.tsv',hash(run+'/plan.json')+'\t'+receipt.indexHash+'\n')
    expect((await load()).author[0].result).toBe('阻塞')
  }
})

it('serves only approved player bytes on the shared and archived site and preserves diagnostic HTML',{timeout:60_000},async()=>{
  const {opts,root}=await fixture()
  const desk=await startDesk({...opts,port:0,mode:'演练',home:resolve('home')})
  const share=await shareHost(desk.c,'127.0.0.1',0)
  try{
    const row=desk.db.item(key)
    await desk.db.decide({key,batch:row.batch,proof:row.proof,expectedSeq:0,requestId:'mock',action:'签收',
      operator:'测试',confirmed:true,comment:'演练',viewport:'390x844'})
    const archive=await fetch(desk.origin+'/api/archive?key=L01@6&batch='+row.batch,{redirect:'manual'})
    const url=new URL(archive.headers.get('location')!)
    const bytes=async(url:string)=>Buffer.from(await (await fetch(url)).arrayBuffer())
    const entry='/play/'+desk.c.siteHash+'/?id=L01&v=6'
    for(const [origin,path] of [[share.origin,entry],[url.origin,url.pathname+url.search],[desk.origin,'/?id=L01&v=6']]){
      for(const [name,b] of tree(root+'/site'))expect(sha(await bytes(origin+(name==='index.html'?path:'/'+name)))).toBe(sha(b))
    }
    for(const [name,b] of tree(root+'/observe'))
      expect(await bytes(desk.origin+(name==='index.html'?'/diagnose/?id=L01&v=6':'/'+name))).toEqual(b)
    for(const origin of [share.origin,url.origin])for(const path of ['/diagnose/','/api/state','/assets/index-observe.js',
      '/levels/L01/6/solution.json','/levels/L02/6/level.json','/play/'+sha('old')+'/'])
      expect((await fetch(origin+path)).status).toBe(404)
  }finally{share.server.close();desk.close()}
})

it('keeps original decisions and exports separate on an explicitly reissued report',{timeout:60_000},async()=>{
  const {opts,receipt}=await fixture()
  const store=(c:Awaited<ReturnType<typeof createCatalog>>)=>createStore({...c,root:resolve('home'),mode:'演练',canShare:false})
  const original=store(await createCatalog(opts)),row=original.item(key)
  const prior=await createCatalog(opts)
  delete prior.entries[0].qaRun
  expect(store(prior).item(key)).toMatchObject({batch:row.batch,proof:row.proof})
  await original.decide({key,batch:row.batch,proof:row.proof,expectedSeq:0,requestId:'back',action:'退回',
    operator:'测试',steps:'操作',expected:'预期',actual:'实测',evidence:'图',owner:'开发',retest:'本组',comment:'重测',viewport:'390x844'})
  expect(store(await createCatalog(opts)).item(key)).toMatchObject({batch:row.batch,status:'已退回'})
  const next={...opts,reissue:'audit-mock',reason:'报告版式修正'}
  const path=run+'/audit-mock/report.json'
  const sourceFile=run+'/report.json'
  write(path,file(sourceFile))
  write('old.json',{...receipt,reportHash:hash(sourceFile)})
  const copied=(await createCatalog({...next,qa:['old.json']})).entries[0]
  expect(copied.author[0].result).toBe('阻塞')
  expect(copied.independent[0].result).toBe('阻塞')
  write(path,JSON.stringify(json(file(sourceFile)),null,2)+'\n ')
  expect((await createCatalog(next)).entries[0].author[0].result).toBe('阻塞')
  write(path,{...json(file(sourceFile)),reissue:{folder:next.reissue,run:basename(run),originalHash:hash(sourceFile),
    planHash:hash(run+'/plan.json'),indexHash:hash(run+'/index.json')}})
  await expect(createCatalog({...next,reason:''})).rejects.toThrow('重出')
  expect((await createCatalog(next)).entries[0].independent[0].result).toBe('阻塞')
  write('renew.json',{...receipt,reportHash:hash(path)})
  const fresh=store(await createCatalog({...next,qa:['renew.json']}))
  expect(fresh.item(key)).toMatchObject({status:'待验收',blockers:[],reviews:[],archived:[{batch:row.batch}]})
  expect(fresh.item(key).batch).not.toBe(row.batch)
  expect(fresh.exportRecords(key,row.batch).record).toMatchObject({action:'退回',reports:[basename(run),receipt.qaRun]})
  expect(store(await createCatalog(opts)).item(key)).toMatchObject({batch:row.batch,status:'已退回'})
})

it('binds each reissue to the report, exact plan, index, folder and untouched frames',{timeout:60_000},async()=>{
  const {opts,receipt}=await fixture()
  const original=run+'/report.json',report=json(file(original))
  const meta={folder:'audit-a',run:basename(run),originalHash:hash(original),planHash:hash(run+'/plan.json'),
    indexHash:hash(run+'/index.json')}
  const path=run+'/audit-a/report.json'
  const renew=async(change:Partial<typeof meta>)=>{
    write(path,{...report,reissue:{...meta,...change}})
    write('renew.json',{...receipt,reportHash:hash(path)})
    return createCatalog({...opts,reissue:'audit-a',reason:'调整版式',qa:['renew.json']})
  }
  const valid=await renew({})
  expect(valid.entries[0].author[0]).toMatchObject({result:'通过',reportHash:hash(path),
    reissue:{originalHash:meta.originalHash,originalResult:'通过'}})
  expect(valid.entries[0].independent[0].result).toBe('通过')
  for(const field of Object.keys(meta)){
    const row=(await renew({[field]:'other'})).entries[0]
    expect(row.author[0].result).toBe('阻塞')
    expect(row.independent[0].result).toBe('阻塞')
  }
  const ready=await renew({})
  write('evidence/replay-fixture-0/case-1.frames.json',{execution:'changed'})
  await expect(ready.verify(key,true)).rejects.toThrow('原始证据变化')
  expect((await renew({})).entries[0].author[0].result).toBe('阻塞')
  write(original,file(path))
  expect((await createCatalog(opts)).entries[0].author[0].result).toBe('阻塞')
})
